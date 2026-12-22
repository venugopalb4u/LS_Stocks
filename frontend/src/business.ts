/** Who runs this site. Shown on the Terms, Privacy, Refund and Contact pages that the payment gateway checks.
 *  FILL THESE IN before applying to Razorpay: a blank one shows on the page as "[to be added]". */
export const BUSINESS = {
  product: 'LS Stocks',
  legalName: '', // your name, or the registered business name, exactly as on the PAN used for Razorpay
  address: '',
  email: '',
  phone: '',
  city: '', // whose courts have jurisdiction, e.g. 'Hyderabad'
  updated: '21 December 2026',
}

/** Online payment (Razorpay) is switched off: people ask for full access and the admin grants it. The payment screens,
 *  pricing and refund pages come back when this is true (the backend also needs its Razorpay keys). */
export const ONLINE_PAYMENTS: boolean = false
