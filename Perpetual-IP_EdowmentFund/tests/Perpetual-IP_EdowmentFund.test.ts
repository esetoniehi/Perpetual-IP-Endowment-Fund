import { describe, it, expect, beforeEach } from 'vitest';
import { Cl } from '@stacks/transactions';

const accounts = simnet.getAccounts();
const deployer = accounts.get('deployer')!;
const user1 = accounts.get('wallet_1')!;
const user2 = accounts.get('wallet_2')!;

describe('Perpetual IP Endowment Fund', () => {
  beforeEach(() => {
    simnet.setEpoch('3.0');
  });

  describe('IP Registration', () => {
    it('should register a new IP successfully', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('My First Song'), Cl.uint(10)],
        user1
      );
      
      expect(result).toBeOk(Cl.uint(1));
    });

    it('should fail with invalid royalty percentage', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('Invalid IP'), Cl.uint(150)],
        user1
      );
      
      expect(result).toBeErr(Cl.uint(106)); // err-invalid-percentage
    });

    it('should increment total IP registered', () => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('Song 1'), Cl.uint(10)],
        user1
      );

      const { result } = simnet.callReadOnlyFn(
        'Perpetual-IP_EdowmentFund',
        'get-total-ip-registered',
        [],
        user1
      );

      expect(result).toBeOk(Cl.uint(1));
    });
  });

  describe('IP Revenue Recording', () => {
    beforeEach(() => {
      // Register an IP first
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('Test Song'), Cl.uint(20)],
        user1
      );
    });

    it('should record revenue and allocate royalties', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'record-ip-revenue',
        [Cl.uint(1), Cl.uint(1000)],
        deployer
      );
      
      // 20% of 1000 = 200
      expect(result).toBeOk(Cl.uint(200));
    });

    it('should update creator balance after revenue', () => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'record-ip-revenue',
        [Cl.uint(1), Cl.uint(1000)],
        deployer
      );

      const { result } = simnet.callReadOnlyFn(
        'Perpetual-IP_EdowmentFund',
        'get-creator-balance',
        [Cl.principal(user1)],
        user1
      );

      expect(result).toBeOk(
        Cl.some(Cl.tuple({ balance: Cl.uint(200), 'total-withdrawn': Cl.uint(0) }))
      );
    });

    it('should fail for non-existent IP', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'record-ip-revenue',
        [Cl.uint(999), Cl.uint(1000)],
        deployer
      );
      
      expect(result).toBeErr(Cl.uint(101)); // err-not-found
    });
  });

  describe('Withdrawals', () => {
    beforeEach(() => {
      // Register IP and record revenue
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('Test Song'), Cl.uint(25)],
        user1
      );
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'record-ip-revenue',
        [Cl.uint(1), Cl.uint(1000)],
        deployer
      );
    });

    it('should allow creator to withdraw earnings', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'withdraw-earnings',
        [Cl.uint(100)],
        user1
      );
      
      expect(result).toBeOk(Cl.uint(100));
    });

    it('should fail with insufficient balance', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'withdraw-earnings',
        [Cl.uint(500)],
        user1
      );
      
      expect(result).toBeErr(Cl.uint(102)); // err-insufficient-balance
    });

    it('should update balance after withdrawal', () => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'withdraw-earnings',
        [Cl.uint(100)],
        user1
      );

      const { result } = simnet.callReadOnlyFn(
        'Perpetual-IP_EdowmentFund',
        'get-creator-balance',
        [Cl.principal(user1)],
        user1
      );

      expect(result).toBeOk(
        Cl.some(Cl.tuple({ balance: Cl.uint(150), 'total-withdrawn': Cl.uint(100) }))
      );
    });
  });

  describe('Beneficiary Management', () => {
    it('should add beneficiary as owner', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'add-beneficiary',
        [Cl.principal(user2), Cl.uint(50)],
        deployer
      );
      
      expect(result).toBeOk(Cl.bool(true));
    });

    it('should fail to add beneficiary as non-owner', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'add-beneficiary',
        [Cl.principal(user2), Cl.uint(50)],
        user1
      );
      
      expect(result).toBeErr(Cl.uint(100)); // err-owner-only
    });

    it('should distribute funds to beneficiary', () => {
      // Add funds to contract
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'deposit-to-fund',
        [Cl.uint(10000)],
        deployer
      );

      // Add beneficiary
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'add-beneficiary',
        [Cl.principal(user2), Cl.uint(50)],
        deployer
      );

      // Distribute
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'distribute-to-beneficiary',
        [Cl.principal(user2), Cl.uint(5000)],
        deployer
      );
      
      expect(result).toBeOk(Cl.uint(5000));
    });
  });

  describe('IP Status Management', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('Test IP'), Cl.uint(15)],
        user1
      );
    });

    it('should deactivate IP', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'deactivate-ip',
        [Cl.uint(1)],
        user1
      );
      
      expect(result).toBeOk(Cl.bool(true));
    });

    it('should reactivate IP', () => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'deactivate-ip',
        [Cl.uint(1)],
        user1
      );

      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'reactivate-ip',
        [Cl.uint(1)],
        user1
      );
      
      expect(result).toBeOk(Cl.bool(true));
    });

    it('should fail to deactivate others IP', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'deactivate-ip',
        [Cl.uint(1)],
        user2
      );
      
      expect(result).toBeErr(Cl.uint(105)); // err-unauthorized
    });

    it('should fail to record revenue for deactivated IP', () => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'deactivate-ip',
        [Cl.uint(1)],
        user1
      );

      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'record-ip-revenue',
        [Cl.uint(1), Cl.uint(1000)],
        deployer
      );
      
      expect(result).toBeErr(Cl.uint(105)); // err-unauthorized
    });
  });

  describe('Royalty Percentage Update', () => {
    beforeEach(() => {
      simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'register-ip',
        [Cl.stringAscii('Test IP'), Cl.uint(15)],
        user1
      );
    });

    it('should update royalty percentage', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'update-royalty-percentage',
        [Cl.uint(1), Cl.uint(25)],
        user1
      );
      
      expect(result).toBeOk(Cl.bool(true));
    });

    it('should fail with invalid percentage', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'update-royalty-percentage',
        [Cl.uint(1), Cl.uint(150)],
        user1
      );
      
      expect(result).toBeErr(Cl.uint(106)); // err-invalid-percentage
    });

    it('should fail if not creator', () => {
      const { result } = simnet.callPublicFn(
        'Perpetual-IP_EdowmentFund',
        'update-royalty-percentage',
        [Cl.uint(1), Cl.uint(25)],
        user2
      );
      
      expect(result).toBeErr(Cl.uint(105)); // err-unauthorized
    });
  });
});