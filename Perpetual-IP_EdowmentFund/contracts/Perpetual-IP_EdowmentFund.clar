;; Perpetual IP Endowment Fund Smart Contract
;; A decentralized fund that manages intellectual property royalties and distributions

;; Constants
(define-constant contract-owner tx-sender)
(define-constant err-owner-only (err u100))
(define-constant err-not-found (err u101))
(define-constant err-insufficient-balance (err u102))
(define-constant err-invalid-amount (err u103))
(define-constant err-already-exists (err u104))
(define-constant err-unauthorized (err u105))
(define-constant err-invalid-percentage (err u106))

;; Data Variables
(define-data-var fund-balance uint u0)
(define-data-var total-ip-registered uint u0)
(define-data-var distribution-threshold uint u1000000) ;; Minimum balance before distribution

;; Data Maps
(define-map ip-registry
  { ip-id: uint }
  {
    creator: principal,
    title: (string-ascii 100),
    royalty-percentage: uint,
    total-earned: uint,
    registered-at: uint,
    active: bool
  }
)

(define-map creator-balances
  { creator: principal }
  { balance: uint, total-withdrawn: uint }
)

(define-map beneficiaries
  { beneficiary: principal }
  { share-percentage: uint, total-received: uint }
)

(define-map ip-revenue
  { ip-id: uint }
  { total-revenue: uint, last-payment: uint }
)

;; Read-only functions

(define-read-only (get-fund-balance)
  (ok (var-get fund-balance))
)

(define-read-only (get-ip-details (ip-id uint))
  (ok (map-get? ip-registry { ip-id: ip-id }))
)

(define-read-only (get-creator-balance (creator principal))
  (ok (map-get? creator-balances { creator: creator }))
)

(define-read-only (get-beneficiary-info (beneficiary principal))
  (ok (map-get? beneficiaries { beneficiary: beneficiary }))
)

(define-read-only (get-ip-revenue (ip-id uint))
  (ok (map-get? ip-revenue { ip-id: ip-id }))
)

(define-read-only (get-total-ip-registered)
  (ok (var-get total-ip-registered))
)

(define-read-only (get-distribution-threshold)
  (ok (var-get distribution-threshold))
)

;; Private functions

(define-private (calculate-royalty (amount uint) (percentage uint))
  (/ (* amount percentage) u100)
)

;; Public functions

;; Register new IP
(define-public (register-ip (title (string-ascii 100)) (royalty-percentage uint))
  (let
    (
      (new-ip-id (+ (var-get total-ip-registered) u1))
    )
    (asserts! (<= royalty-percentage u100) err-invalid-percentage)
    (asserts! (is-none (map-get? ip-registry { ip-id: new-ip-id })) err-already-exists)
    
    (map-set ip-registry
      { ip-id: new-ip-id }
      {
        creator: tx-sender,
        title: title,
        royalty-percentage: royalty-percentage,
        total-earned: u0,
        registered-at: stacks-block-height,
        active: true
      }
    )
    
    (map-set ip-revenue
      { ip-id: new-ip-id }
      { total-revenue: u0, last-payment: u0 }
    )
    
    (var-set total-ip-registered new-ip-id)
    (ok new-ip-id)
  )
)

;; Deposit funds to the endowment (simulating revenue from IP usage)
(define-public (deposit-to-fund (amount uint))
  (begin
    (asserts! (> amount u0) err-invalid-amount)
    (var-set fund-balance (+ (var-get fund-balance) amount))
    (ok true)
  )
)

;; Record IP revenue and allocate to creator
(define-public (record-ip-revenue (ip-id uint) (amount uint))
  (let
    (
      (ip-data (unwrap! (map-get? ip-registry { ip-id: ip-id }) err-not-found))
      (creator (get creator ip-data))
      (royalty-amount (calculate-royalty amount (get royalty-percentage ip-data)))
      (current-balance (default-to { balance: u0, total-withdrawn: u0 } 
                                   (map-get? creator-balances { creator: creator })))
      (current-revenue (default-to { total-revenue: u0, last-payment: u0 }
                                   (map-get? ip-revenue { ip-id: ip-id })))
    )
    (asserts! (get active ip-data) err-unauthorized)
    (asserts! (> amount u0) err-invalid-amount)
    
    ;; Update IP registry
    (map-set ip-registry
      { ip-id: ip-id }
      (merge ip-data { total-earned: (+ (get total-earned ip-data) royalty-amount) })
    )
    
    ;; Update IP revenue tracking
    (map-set ip-revenue
      { ip-id: ip-id }
      {
        total-revenue: (+ (get total-revenue current-revenue) amount),
        last-payment: stacks-block-height
      }
    )
    
    ;; Update creator balance
    (map-set creator-balances
      { creator: creator }
      {
        balance: (+ (get balance current-balance) royalty-amount),
        total-withdrawn: (get total-withdrawn current-balance)
      }
    )
    
    ;; Add to fund balance
    (var-set fund-balance (+ (var-get fund-balance) amount))
    (ok royalty-amount)
  )
)

;; Withdraw earnings (for creators)
(define-public (withdraw-earnings (amount uint))
  (let
    (
      (creator-data (unwrap! (map-get? creator-balances { creator: tx-sender }) err-not-found))
      (current-balance (get balance creator-data))
    )
    (asserts! (>= current-balance amount) err-insufficient-balance)
    (asserts! (> amount u0) err-invalid-amount)
    
    (map-set creator-balances
      { creator: tx-sender }
      {
        balance: (- current-balance amount),
        total-withdrawn: (+ (get total-withdrawn creator-data) amount)
      }
    )
    
    (var-set fund-balance (- (var-get fund-balance) amount))
    (ok amount)
  )
)

;; Add beneficiary to receive fund distributions
(define-public (add-beneficiary (beneficiary principal) (share-percentage uint))
  (begin
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (asserts! (<= share-percentage u100) err-invalid-percentage)
    
    (map-set beneficiaries
      { beneficiary: beneficiary }
      { share-percentage: share-percentage, total-received: u0 }
    )
    (ok true)
  )
)

;; Distribute funds to beneficiary
(define-public (distribute-to-beneficiary (beneficiary principal) (amount uint))
  (let
    (
      (beneficiary-data (unwrap! (map-get? beneficiaries { beneficiary: beneficiary }) err-not-found))
      (current-fund (var-get fund-balance))
    )
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (asserts! (>= current-fund amount) err-insufficient-balance)
    (asserts! (> amount u0) err-invalid-amount)
    
    (map-set beneficiaries
      { beneficiary: beneficiary }
      {
        share-percentage: (get share-percentage beneficiary-data),
        total-received: (+ (get total-received beneficiary-data) amount)
      }
    )
    
    (var-set fund-balance (- current-fund amount))
    (ok amount)
  )
)

;; Deactivate IP (stop earning royalties)
(define-public (deactivate-ip (ip-id uint))
  (let
    (
      (ip-data (unwrap! (map-get? ip-registry { ip-id: ip-id }) err-not-found))
    )
    (asserts! (is-eq tx-sender (get creator ip-data)) err-unauthorized)
    
    (map-set ip-registry
      { ip-id: ip-id }
      (merge ip-data { active: false })
    )
    (ok true)
  )
)

;; Reactivate IP (resume earning royalties)
(define-public (reactivate-ip (ip-id uint))
  (let
    (
      (ip-data (unwrap! (map-get? ip-registry { ip-id: ip-id }) err-not-found))
    )
    (asserts! (is-eq tx-sender (get creator ip-data)) err-unauthorized)
    
    (map-set ip-registry
      { ip-id: ip-id }
      (merge ip-data { active: true })
    )
    (ok true)
  )
)

;; Update distribution threshold
(define-public (set-distribution-threshold (new-threshold uint))
  (begin
    (asserts! (is-eq tx-sender contract-owner) err-owner-only)
    (var-set distribution-threshold new-threshold)
    (ok true)
  )
)

;; Update IP royalty percentage (only by creator)
(define-public (update-royalty-percentage (ip-id uint) (new-percentage uint))
  (let
    (
      (ip-data (unwrap! (map-get? ip-registry { ip-id: ip-id }) err-not-found))
    )
    (asserts! (is-eq tx-sender (get creator ip-data)) err-unauthorized)
    (asserts! (<= new-percentage u100) err-invalid-percentage)
    
    (map-set ip-registry
      { ip-id: ip-id }
      (merge ip-data { royalty-percentage: new-percentage })
    )
    (ok true)
  )
)