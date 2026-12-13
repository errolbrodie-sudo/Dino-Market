/**
 * DINU MARKET: Full-Stack Client Application
 * Implements Navigation (8 Departments, 41 Subcategories, 4 Regions, Excluding Mighty Rewards),
 * Multi-Language Selector (English, Hebrew, Indian/Hindi, Thai, Sri Lankan/Sinhala, Philippine/Filipino),
 * Predictive Search, Faceted Catalog, PDP with Front/Back Photo Gallery, Persistent & Merged Basket,
 * 9-Step Checkout, Customer Account Portal, and 15-Module Administration Dashboard.
 */

const state = {
  lang: 'en',
  langSwitchSeq: 0,
  activePdpProductId: null,
  activePolicyModalType: null,
  activeAuthModalMode: null,
  userExplicitLang: false,
  currentView: 'storefront',
  navigation: [],
  regions: [],
  shippingZones: [],
  paymentConfig: {},
  user: null,
  wishlist: JSON.parse(localStorage.getItem('dinu_wishlist') || '[]'),
  newsletterSubscribers: JSON.parse(localStorage.getItem('dinu_newsletter') || '[{"email":"subscriber@example.co.il","subscribed_at":"2026-11-11T09:00:00Z","explicit_consent":true}]'),
  promotionalOffers: JSON.parse(localStorage.getItem('dinu_promo_offers') || '[]'),
  cart: JSON.parse(localStorage.getItem('dinu_cart_fallback') || '{"items":[],"item_count":0,"subtotal_ils":0,"discounted_subtotal_ils":0,"discount_amount_ils":0,"shipping_cost_ils":25,"vat_included_ils":0,"total_ils":0,"zone_name":"Gush Dan & Tel Aviv Metro"}'),
  products: [],
  regionProducts: [],
  allProducts: [],
  vendors: [],
  isLoadingProducts: false,
  isLoadingRegionProducts: false,
  catalogueError: null,
  rlsBlockingAnonRead: false,
  shopPage: 1,
  shopHasMore: false,
  shopTotal: 0,
  regionPage: 1,
  regionHasMore: false,
  regionTotal: 0,
  realtimeChannel: null,
  realtimeDebounceTimer: null,
  lastVisibilityRefreshAt: 0,
  activeRegionPage: null,
  activeRegionalPage: 'philippines',
  regionalPageLimit: 24,
  regionPageFilters: {
    region: 'philippines',
    category: '',
    subcategory: '',
    vendor: '',
    size: '',
    dietary: '',
    maxPrice: 99999,
    sort: 'featured'
  },
  filters: {
    category: '',
    subcategory: '',
    region: '',
    tripBox: false,
    size: '',
    q: '',
    vendor: '',
    dietary: '',
    inStock: false,
    onSale: false,
    authenticOnly: false,
    maxPrice: 99999,
    sort: 'featured'
  },
  checkout: {
    is_guest: false,
    first_name: '',
    last_name: '',
    email: '',
    recipient_name: '',
    phone: '',
    country: 'Israel',
    zone_code: 'IL-Z1',
    city: 'Tel Aviv-Yafo',
    street_address: '',
    building_number: '',
    apartment_floor: '',
    entrance_code: '',
    postal_code: '',
    delivery_notes: '',
    delivery_method: 'standard',
    payment_method: 'credit_card',
    installments: 1,
    cardholder_name: '',
    card_last4: '',
    card_expiry: '',
    card_cvv: '',
    pending_idempotency_key: '',
    submitting: false,
    simulate_decline: false,
    save_address: true,
    last_confirmed_order: null
  },
  testMode: {
    enabled: false,
    payment_provider_mode: 'live',
    order_email_override: '',
    default_payment: null
  },
  accountData: {
    addresses: [],
    orders: JSON.parse(localStorage.getItem('dinu_orders_fallback') || '[]')
  },
  adminData: null,
  adminRowDrafts: {}, // { [productId]: { price_ils, cost_ils, stock_quantity } }
  adminRowSaving: {}, // { [productId]: boolean }
  adminRowErrors: {}, // { [productId]: string }
  adminBarcodeSearchOpen: false,
  adminBarcodeSearchQuery: '',
  adminBarcodeSearchResults: [],
  adminBarcodeSearchLoading: false,
  adminBarcodeSearchError: '',
  adminBarcodeSearchHasMore: false,
  adminBarcodeSearchDropdownOpen: false,
  adminBarcodeSearchActiveIdx: -1,
  adminBarcodeSearchSeq: 0,
  adminBarcodeSearchTimer: null,
  adminBarcodeFilter: null, // null | { id: string, barcode: string, product: object }
  adminCatalogueScrollTop: 0,
  adminResetCatalogueScroll: false,
  adminOrderSearchOpen: false,
  adminOrderSearchBy: 'order_number', // 'order_number' | 'customer'
  adminOrderSearchQuery: '',
  adminOrderSearchSuggestions: [],
  adminOrderSearchLoading: false,
  adminOrderSearchError: '',
  adminOrderSearchDropdownOpen: false,
  adminOrderSearchActiveIdx: -1,
  adminOrderSearchSeq: 0,
  adminOrderSearchTimer: null,
  adminOrderActiveFilter: null, // null | { type, label, order_number?, customer_id?, customer_email?, customer_name?, query? }
  adminFilteredOrders: null, // null | Array of matching orders
  adminOrdersScrollTop: 0,
  adminResetOrdersScroll: false,
  backInStockProducts: [],
  backInStockLoaded: false,
  adminBisSearchOpen: false,
  adminBisSearchQuery: '',
  adminBisSearchResults: [],
  adminBisSearchLoading: false,
  adminBisSearchError: '',
  adminBisSearchSeq: 0,
  adminBisSearchTimer: null,
  adminBisPending: [], // Array of product objects selected in search, not yet saved
  adminBisSelectedIds: [], // Array of assigned product_id strings checked for removal
  adminBisSaving: false,
  adminBisScrollTop: 0,
  adminResetBisScroll: false,
  adminAddProductOpen: false,
  adminProductFormMode: null, // null | 'add' | 'edit'
  adminSelectedProductId: null,
  adminEditingProductId: null,
  adminProductSnapshot: null,
  adminEditReturnScrollY: 0,
  adminNewProduct: {
    barcode: '',
    barcodeVerified: false,
    verifying: false,
    loading: false,
    product_name: '',
    category: '',
    country_of_origin: '',
    barcode_country: '',
    countrySelectMode: '',
    worldCountryQuery: '',
    supplier: '',
    price: '0.00',
    cost: '0.00',
    items_in_stock: '0',
    volume_weight: '',
    image_link: '',
    existing_image_url: '',
    image_data_url: '',
    image_file_name: '',
    remove_image: false,
    ingredients: '',
    sources: [],
    unverified_fields: [],
    ai_notice: '',
    error_message: '',
    saving: false
  }
};

const WORLD_COUNTRIES = [
  'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan',
  'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi',
  'Cabo Verde', 'Cambodia', 'Cameroon', 'Canada', 'Central African Republic', 'Chad', 'Chile', 'China', 'Colombia', 'Comoros', 'Congo', 'Costa Rica', 'Croatia', 'Cuba', 'Cyprus', 'Czechia',
  'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic',
  'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia',
  'Fiji', 'Finland', 'France',
  'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala', 'Guinea', 'Guinea-Bissau', 'Guyana',
  'Haiti', 'Honduras', 'Hong Kong', 'Hungary',
  'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy',
  'Jamaica', 'Japan', 'Jordan',
  'Kazakhstan', 'Kenya', 'Kiribati', 'Kuwait', 'Kyrgyzstan',
  'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg',
  'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar',
  'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway',
  'Oman',
  'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal',
  'Qatar',
  'Romania', 'Russia', 'Rwanda',
  'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'Sao Tome and Principe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria',
  'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu',
  'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan',
  'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam',
  'Yemen', 'Zambia', 'Zimbabwe'
];

const FOUR_REGION_COUNTRIES = ['India', 'Thailand', 'Sri Lanka', 'Philippines'];

const ADMIN_ORDERS_I18N = {
  en: {
    headingTitle: 'Orders Management',
    ordersWord: 'Orders',
    supabaseLive: 'Supabase Live',
    searchAnOrder: 'Search an order',
    refresh: 'Refresh',
    searchBy: 'Search By',
    orderNumberOption: 'Order #',
    customerOption: 'Customer',
    searchLabel: 'Search',
    searchOrderPlaceholder: 'Enter complete or partial Order #...',
    searchCustomerPlaceholder: 'Enter customer first name, last name, or full name...',
    clearSearch: 'Clear Search',
    cancel: 'Cancel',
    noMatchingOrders: 'No matching orders found.',
    noOrdersYet: 'No customer orders placed yet. Complete a test checkout (Guest or Signed-In) to manage orders here.',
    searching: 'Searching orders in Supabase...',
    searchError: 'Unable to search orders. Please try again.',
    showingMatching: 'Showing {count} matching order(s)',
    filteredByOrder: 'Order #',
    filteredByCustomer: 'Customer',
    ordersCountBadge: '{count} order(s)',
    colOrderNum: 'Order #',
    colCustomer: 'Customer',
    colItems: 'Items',
    colTotal: 'Total (₪)',
    colOrderStatus: 'Order Status',
    colPaymentStatus: 'Payment Status',
    colActions: 'Actions',
    btnUpdate: 'Update',
    btnRefund: 'Refund',
    stockDeducted: '✓ Stock Deducted',
    navTitle: 'Admin Sections',
    navOverview: 'Overview & KPIs',
    navCatalogue: 'Catalog & Inventory',
    navBackInStock: 'Back in stock this week',
    navOrders: 'Orders Management',
    navCustomers: 'Customer Accounts',
    navDeliveryZones: 'Delivery Zones'
  },
  he: {
    headingTitle: 'ניהול הזמנות',
    ordersWord: 'הזמנות',
    supabaseLive: 'Supabase חי',
    searchAnOrder: 'חיפוש הזמנה',
    refresh: 'רענון',
    searchBy: 'חיפוש לפי',
    orderNumberOption: 'מס׳ הזמנה',
    customerOption: 'לקוח',
    searchLabel: 'חיפוש',
    searchOrderPlaceholder: 'הזינו מספר הזמנה מלא או חלקי...',
    searchCustomerPlaceholder: 'הזינו שם פרטי, שם משפחה או שם מלא של לקוח...',
    clearSearch: 'נקה חיפוש',
    cancel: 'ביטול',
    noMatchingOrders: 'לא נמצאו הזמנות תואמות.',
    noOrdersYet: 'טרם בוצעו הזמנות לקוחות. בצעו הזמנה לדוגמה כדי לנהל הזמנות כאן.',
    searching: 'מחפש הזמנות ב-Supabase...',
    searchError: 'לא ניתן לחפש הזמנות כרגע. אנא נסו שוב.',
    showingMatching: 'מציג {count} הזמנות תואמות',
    filteredByOrder: 'מס׳ הזמנה',
    filteredByCustomer: 'לקוח',
    ordersCountBadge: '{count} הזמנות',
    colOrderNum: 'מס׳ הזמנה',
    colCustomer: 'לקוח',
    colItems: 'פריטים',
    colTotal: 'סה״כ (₪)',
    colOrderStatus: 'סטטוס הזמנה',
    colPaymentStatus: 'סטטוס תשלום',
    colActions: 'פעולות',
    btnUpdate: 'עדכון',
    btnRefund: 'זיכוי',
    stockDeducted: '✓ מלאי עודכן',
    navTitle: 'ניווט בלוח הניהול',
    navOverview: 'סקירה ונתונים',
    navCatalogue: 'קטלוג ומלאי',
    navBackInStock: 'חזר למלאי השבוע',
    navOrders: 'ניהול הזמנות',
    navCustomers: 'חשבונות לקוחות',
    navDeliveryZones: 'אזורי משלוח'
  },
  tl: {
    headingTitle: 'Pamamahala ng mga Order',
    ordersWord: 'mga Order',
    supabaseLive: 'Supabase Live',
    searchAnOrder: 'Maghanap ng order',
    refresh: 'I-refresh',
    searchBy: 'Hanapin ayon sa',
    orderNumberOption: 'Order #',
    customerOption: 'Customer',
    searchLabel: 'Maghanap',
    searchOrderPlaceholder: 'Ilagay ang kumpleto o bahaging Order #...',
    searchCustomerPlaceholder: 'Ilagay ang pangalan, apelyido, o buong pangalan ng customer...',
    clearSearch: 'I-clear ang Paghahanap',
    cancel: 'Kanselahin',
    noMatchingOrders: 'Walang nahanap na katugmang order.',
    noOrdersYet: 'Wala pang order ng customer. Kumpletuhin ang isang test checkout upang pamahalaan ang mga order dito.',
    searching: 'Naghahanap ng mga order sa Supabase...',
    searchError: 'Hindi mahanap ang mga order. Pakisubukan muli.',
    showingMatching: 'Nagpapakita ng {count} katugmang order',
    filteredByOrder: 'Order #',
    filteredByCustomer: 'Customer',
    ordersCountBadge: '{count} order',
    colOrderNum: 'Order #',
    colCustomer: 'Customer',
    colItems: 'Mga Item',
    colTotal: 'Kabuuan (₪)',
    colOrderStatus: 'Status ng Order',
    colPaymentStatus: 'Status ng Bayad',
    colActions: 'Mga Aksyon',
    btnUpdate: 'I-update',
    btnRefund: 'I-refund',
    stockDeducted: '✓ Nabawas sa Stock',
    navTitle: 'Mga Seksyon ng Admin',
    navOverview: 'Buod at KPI',
    navCatalogue: 'Katalogo at Imbentaryo',
    navBackInStock: 'Bumalik sa stock ngayong linggo',
    navOrders: 'Pamamahala ng Order',
    navCustomers: 'Mga Account ng Customer',
    navDeliveryZones: 'Mga Delivery Zone'
  },
  th: {
    headingTitle: 'การจัดการคำสั่งซื้อ',
    ordersWord: 'คำสั่งซื้อ',
    supabaseLive: 'Supabase Live',
    searchAnOrder: 'ค้นหาคำสั่งซื้อ',
    refresh: 'รีเฟรช',
    searchBy: 'ค้นหาตาม',
    orderNumberOption: 'หมายเลขคำสั่งซื้อ',
    customerOption: 'ลูกค้า',
    searchLabel: 'ค้นหา',
    searchOrderPlaceholder: 'กรอกหมายเลขคำสั่งซื้อทั้งหมดหรือบางส่วน...',
    searchCustomerPlaceholder: 'กรอกชื่อ นามสกุล หรือชื่อเต็มของลูกค้า...',
    clearSearch: 'ล้างการค้นหา',
    cancel: 'ยกเลิก',
    noMatchingOrders: 'ไม่พบคำสั่งซื้อที่ตรงกัน',
    noOrdersYet: 'ยังไม่มีคำสั่งซื้อจากลูกค้า',
    searching: 'กำลังค้นหาคำสั่งซื้อใน Supabase...',
    searchError: 'ไม่สามารถค้นหาคำสั่งซื้อได้ กรุณาลองใหม่อีกครั้ง',
    showingMatching: 'แสดง {count} คำสั่งซื้อที่ตรงกัน',
    filteredByOrder: 'หมายเลขคำสั่งซื้อ',
    filteredByCustomer: 'ลูกค้า',
    ordersCountBadge: '{count} คำสั่งซื้อ',
    colOrderNum: 'หมายเลขคำสั่งซื้อ',
    colCustomer: 'ลูกค้า',
    colItems: 'รายการสินค้า',
    colTotal: 'ยอดรวม (₪)',
    colOrderStatus: 'สถานะคำสั่งซื้อ',
    colPaymentStatus: 'สถานะการชำระเงิน',
    colActions: 'การดำเนินการ',
    btnUpdate: 'อัปเดต',
    btnRefund: 'คืนเงิน',
    stockDeducted: '✓ ตัดสต็อกแล้ว',
    navTitle: 'ส่วนผู้ดูแลระบบ',
    navOverview: 'ภาพรวมและสถิติ',
    navCatalogue: 'แคตตาล็อกและสต็อก',
    navBackInStock: 'กลับมาในสต็อกสัปดาห์นี้',
    navOrders: 'การจัดการคำสั่งซื้อ',
    navCustomers: 'บัญชีลูกค้า',
    navDeliveryZones: 'พื้นที่จัดส่ง'
  },
  hi: {
    headingTitle: 'ऑर्डर प्रबंधन',
    ordersWord: 'ऑर्डर',
    supabaseLive: 'Supabase लाइव',
    searchAnOrder: 'ऑर्डर खोजें',
    refresh: 'रीफ़्रेश करें',
    searchBy: 'खोज का प्रकार',
    orderNumberOption: 'ऑर्डर #',
    customerOption: 'ग्राहक',
    searchLabel: 'खोजें',
    searchOrderPlaceholder: 'पूरा या आंशिक ऑर्डर # दर्ज करें...',
    searchCustomerPlaceholder: 'ग्राहक का पहला नाम, उपनाम या पूरा नाम दर्ज करें...',
    clearSearch: 'खोज साफ़ करें',
    cancel: 'रद्द करें',
    noMatchingOrders: 'कोई मेल खाता ऑर्डर नहीं मिला।',
    noOrdersYet: 'अभी तक कोई ग्राहक ऑर्डर नहीं दिया गया है।',
    searching: 'Supabase में ऑर्डर खोजे जा रहे हैं...',
    searchError: 'ऑर्डर खोजने में असमर्थ। कृपया पुनः प्रयास करें।',
    showingMatching: '{count} मेल खाते ऑर्डर दिखाए जा रहे हैं',
    filteredByOrder: 'ऑर्डर #',
    filteredByCustomer: 'ग्राहक',
    ordersCountBadge: '{count} ऑर्डर',
    colOrderNum: 'ऑर्डर #',
    colCustomer: 'ग्राहक',
    colItems: 'आइटम',
    colTotal: 'कुल (₪)',
    colOrderStatus: 'ऑर्डर स्थिति',
    colPaymentStatus: 'भुगतान स्थिति',
    colActions: 'कार्रवाई',
    btnUpdate: 'अपडेट करें',
    btnRefund: 'रिफ़ंड',
    stockDeducted: '✓ स्टॉक घटाया गया',
    navTitle: 'एडमिन अनुभाग',
    navOverview: 'अवलोकन और KPI',
    navCatalogue: 'कैटलॉग और इन्वेंटरी',
    navBackInStock: 'इस सप्ताह स्टॉक में वापस',
    navOrders: 'ऑर्डर प्रबंधन',
    navCustomers: 'ग्राहक खाते',
    navDeliveryZones: 'डिलीवरी ज़ोन'
  },
  si: {
    headingTitle: 'ඇණවුම් කළමනාකරණය',
    ordersWord: 'ඇණවුම්',
    supabaseLive: 'Supabase සජීවී',
    searchAnOrder: 'ඇණවුමක් සොයන්න',
    refresh: 'නැවුම් කරන්න',
    searchBy: 'සෙවුම් ක්‍රමය',
    orderNumberOption: 'ඇණවුම් #',
    customerOption: 'පාරිභෝගිකයා',
    searchLabel: 'සොයන්න',
    searchOrderPlaceholder: 'සම්පූර්ණ හෝ අර්ධ ඇණවුම් අංකය ඇතුළත් කරන්න...',
    searchCustomerPlaceholder: 'පාරිභෝගිකයාගේ මුල් නම, අවසන් නම හෝ සම්පූර්ණ නම ඇතුළත් කරන්න...',
    clearSearch: 'සෙවුම මකන්න',
    cancel: 'අවලංගු කරන්න',
    noMatchingOrders: 'ගැලපෙන ඇණවුම් හමු නොවීය.',
    noOrdersYet: 'තවම පාරිභෝගික ඇණවුම් කිසිවක් නොමැත.',
    searching: 'Supabase හි ඇණවුම් සොයමින්...',
    searchError: 'ඇණවුම් සෙවීමට නොහැකි විය. කරුණාකර නැවත උත්සාහ කරන්න.',
    showingMatching: 'ගැලපෙන ඇණවුම් {count} ක් පෙන්වයි',
    filteredByOrder: 'ඇණවුම් #',
    filteredByCustomer: 'පාරිභෝගිකයා',
    ordersCountBadge: 'ඇණවුම් {count}',
    colOrderNum: 'ඇණවුම් #',
    colCustomer: 'පාරිභෝගිකයා',
    colItems: 'අයිතම',
    colTotal: 'මුළු එකතුව (₪)',
    colOrderStatus: 'ඇණවුම් තත්ත්වය',
    colPaymentStatus: 'ගෙවීම් තත්ත්වය',
    colActions: 'ක්‍රියා',
    btnUpdate: 'යාවත්කාලීන කරන්න',
    btnRefund: 'මුදල් ආපසු ගෙවන්න',
    stockDeducted: '✓ තොග අඩු කරන ලදී',
    navTitle: 'පරිපාලන අංශ',
    navOverview: 'සාරාංශය සහ KPI',
    navCatalogue: 'නාමාවලිය සහ තොග',
    navBackInStock: 'මෙම සතියේ තොගයට නැවත පැමිණි',
    navOrders: 'ඇණවුම් කළමනාකරණය',
    navCustomers: 'පාරිභෝගික ගිණුම්',
    navDeliveryZones: 'බෙදාහැරීමේ කලාප'
  }
};

function tao(key, vars = null) {
  const lang = state.lang || 'en';
  const dict = ADMIN_ORDERS_I18N[lang] || ADMIN_ORDERS_I18N.en;
  let str = dict[key] !== undefined ? dict[key] : (ADMIN_ORDERS_I18N.en[key] ?? key);
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return str;
}

const ADMIN_BIS_I18N = {
  en: {
    sectionTitle: 'Back in stock this week',
    productsWord: 'Products',
    btnSearch: 'Search products',
    btnAdd: 'Add products',
    btnRemove: 'Remove products',
    btnCloseSearch: 'Close search',
    searchPlaceholder: 'Search by Barcode or Product Name...',
    searching: 'Searching products in Supabase...',
    noSearchMatches: 'No matching products found.',
    emptyAssigned: 'No products are currently assigned to Back in stock this week. Click "Search products" to select items.',
    colSelect: 'Select',
    colBarcode: 'Barcode',
    colName: 'Product Name',
    colOrigin: 'Country of Origin',
    colPrice: 'Price (₪)',
    colSpecialPrice: 'Special Price (₪)',
    colCost: 'Cost (₪)',
    colStock: 'Items in Stock',
    badgePending: 'Pending (Click "Add products" to save)',
    badgeAlreadyAssigned: 'Already assigned',
    badgeOutOfStock: 'Out of stock',
    badgeOosHidden: 'Out of stock (Hidden on landing page)',
    msgAddedSuccess: 'Selected products have been successfully added to Back in stock this week.',
    msgNoPending: 'Please search and select at least one product before clicking Add products.',
    msgNoSelectedRemove: 'Please select at least one assigned product to remove.',
    msgOutOfStockBlock: 'Out-of-stock products cannot be added to Back in stock this week.',
    msgDuplicateBlock: 'This product is already assigned to Back in stock this week.',
    confirmRemoveTitle: 'Remove from Back in stock this week',
    confirmRemoveBody: 'Are you sure you want to remove the selected products from the Back in stock this week section?',
    confirmBtn: 'Confirm',
    cancelBtn: 'Cancel',
    pendingNote: '{count} pending selection(s) ready to add — not visible on the landing page until you click "Add products".',
    btnClearPending: 'Clear pending',
    btnSelect: 'Select',
    btnSelected: 'Selected'
  },
  he: {
    sectionTitle: 'חזר למלאי השבוע',
    productsWord: 'מוצרים',
    btnSearch: 'חיפוש מוצרים',
    btnAdd: 'הוספת מוצרים',
    btnRemove: 'הסרת מוצרים',
    btnCloseSearch: 'סגירת חיפוש',
    searchPlaceholder: 'חיפוש לפי ברקוד או שם מוצר...',
    searching: 'מחפש מוצרים ב-Supabase...',
    noSearchMatches: 'לא נמצאו מוצרים תואמים.',
    emptyAssigned: 'אין מוצרים משויכים כרגע ל"חזר למלאי השבוע". לחצו על "חיפוש מוצרים" כדי לבחור פריטים.',
    colSelect: 'בחירה',
    colBarcode: 'ברקוד',
    colName: 'שם המוצר',
    colOrigin: 'ארץ מקור',
    colPrice: 'מחיר (₪)',
    colSpecialPrice: 'מחיר מיוחד (₪)',
    colCost: 'עלות (₪)',
    colStock: 'מלאי',
    badgePending: 'ממתין לשמירה (לחצו על "הוספת מוצרים")',
    badgeAlreadyAssigned: 'כבר משויך',
    badgeOutOfStock: 'אזל מהמלאי',
    badgeOosHidden: 'אזל מהמלאי (מוסתר בדף הבית)',
    msgAddedSuccess: 'המוצרים שנבחרו נוספו בהצלחה אל חזר למלאי השבוע.',
    msgNoPending: 'אנא חפשו ובחרו לפחות מוצר אחד לפני הלחיצה על הוספת מוצרים.',
    msgNoSelectedRemove: 'אנא סמנו לפחות מוצר אחד להסרה.',
    msgOutOfStockBlock: 'לא ניתן להוסיף מוצרים שאזלו מהמלאי אל חזר למלאי השבוע.',
    msgDuplicateBlock: 'מוצר זה כבר משויך אל חזר למלאי השבוע.',
    confirmRemoveTitle: 'הסרה מחזר למלאי השבוע',
    confirmRemoveBody: 'האם אתם בטוחים שברצונכם להסיר את המוצרים שנבחרו ממדור חזר למלאי השבוע?',
    confirmBtn: 'אישור',
    cancelBtn: 'ביטול',
    pendingNote: '{count} מוצרים ממתינים להוספה — לא יוצגו בדף הבית עד שתלחצו על "הוספת מוצרים".',
    btnClearPending: 'נקה ממתינים',
    btnSelect: 'בחירה',
    btnSelected: 'נבחר'
  },
  tl: {
    sectionTitle: 'Bumalik sa stock ngayong linggo',
    productsWord: 'Mga Produkto',
    btnSearch: 'Maghanap ng produkto',
    btnAdd: 'Magdagdag ng produkto',
    btnRemove: 'Alisin ang produkto',
    btnCloseSearch: 'Isara ang paghahanap',
    searchPlaceholder: 'Maghanap ayon sa Barcode o Pangalan ng Produkto...',
    searching: 'Naghahanap ng mga produkto sa Supabase...',
    noSearchMatches: 'Walang nahanap na katugmang produkto.',
    emptyAssigned: 'Walang nakatalagang produkto sa ngayon.',
    colSelect: 'Piliin',
    colBarcode: 'Barcode',
    colName: 'Pangalan ng Produkto',
    colOrigin: 'Bansa ng Pinagmulan',
    colPrice: 'Presyo (₪)',
    colSpecialPrice: 'Espesyal na Presyo (₪)',
    colCost: 'Gastos (₪)',
    colStock: 'Stock',
    badgePending: 'Nakabinbin (I-click ang "Magdagdag")',
    badgeAlreadyAssigned: 'Nakatalaga na',
    badgeOutOfStock: 'Ubos na ang stock',
    badgeOosHidden: 'Ubos na ang stock (Nakatago sa landing page)',
    msgAddedSuccess: 'Matagumpay na naidagdag ang mga napiling produkto sa Back in stock this week.',
    msgNoPending: 'Mangyaring pumili ng kahit isang produkto muna.',
    msgNoSelectedRemove: 'Mangyaring pumili ng kahit isang produkto na aalisin.',
    msgOutOfStockBlock: 'Hindi maaaring idagdag ang mga produktong ubos na ang stock.',
    msgDuplicateBlock: 'Nakatalaga na ang produktong ito.',
    confirmRemoveTitle: 'Alisin sa Back in stock this week',
    confirmRemoveBody: 'Sigurado ka bang gusto mong alisin ang mga napiling produkto mula sa seksyong ito?',
    confirmBtn: 'Kumpirmahin',
    cancelBtn: 'Kanselahin',
    pendingNote: '{count} nakabinbing produkto — hindi pa makikita sa landing page hanggang i-save.',
    btnClearPending: 'I-clear ang nakabinbin',
    btnSelect: 'Piliin',
    btnSelected: 'Napili'
  },
  th: {
    sectionTitle: 'กลับมาในสต็อกสัปดาห์นี้',
    productsWord: 'สินค้า',
    btnSearch: 'ค้นหาสินค้า',
    btnAdd: 'เพิ่มสินค้า',
    btnRemove: 'ลบสินค้า',
    btnCloseSearch: 'ปิดการค้นหา',
    searchPlaceholder: 'ค้นหาด้วยบาร์โค้ดหรือชื่อสินค้า...',
    searching: 'กำลังค้นหาสินค้าใน Supabase...',
    noSearchMatches: 'ไม่พบสินค้าที่ตรงกัน',
    emptyAssigned: 'ยังไม่มีสินค้าที่กำหนดไว้ในส่วนนี้',
    colSelect: 'เลือก',
    colBarcode: 'บาร์โค้ด',
    colName: 'ชื่อสินค้า',
    colOrigin: 'ประเทศต้นทาง',
    colPrice: 'ราคา (₪)',
    colSpecialPrice: 'ราคาพิเศษ (₪)',
    colCost: 'ต้นทุน (₪)',
    colStock: 'สินค้าในสต็อก',
    badgePending: 'รอดำเนินการ (คลิก "เพิ่มสินค้า")',
    badgeAlreadyAssigned: 'กำหนดไว้แล้ว',
    badgeOutOfStock: 'สินค้าหมด',
    badgeOosHidden: 'สินค้าหมด (ซ่อนจากหน้าแรก)',
    msgAddedSuccess: 'เพิ่มสินค้าที่เลือกลงในส่วนกลับมาในสต็อกสัปดาห์นี้เรียบร้อยแล้ว',
    msgNoPending: 'กรุณาค้นหาและเลือกสินค้าอย่างน้อย 1 รายการก่อน',
    msgNoSelectedRemove: 'กรุณาเลือกสินค้าอย่างน้อย 1 รายการเพื่อลบ',
    msgOutOfStockBlock: 'ไม่สามารถเพิ่มสินค้าที่หมดสต็อกได้',
    msgDuplicateBlock: 'สินค้านี้ถูกเพิ่มไว้แล้ว',
    confirmRemoveTitle: 'ลบออกจากกลับมาในสต็อกสัปดาห์นี้',
    confirmRemoveBody: 'คุณแน่ใจหรือไม่ว่าต้องการลบสินค้าที่เลือกออกจากส่วนกลับมาในสต็อกสัปดาห์นี้?',
    confirmBtn: 'ยืนยัน',
    cancelBtn: 'ยกเลิก',
    pendingNote: '{count} รายการรอเพิ่ม — จะยังไม่แสดงบนหน้าแรกจนกว่าจะคลิกเพิ่มสินค้า',
    btnClearPending: 'ล้างรายการรอเพิ่ม',
    btnSelect: 'เลือก',
    btnSelected: 'เลือกแล้ว'
  },
  hi: {
    sectionTitle: 'इस सप्ताह स्टॉक में वापस',
    productsWord: 'उत्पाद',
    btnSearch: 'उत्पाद खोजें',
    btnAdd: 'उत्पाद जोड़ें',
    btnRemove: 'उत्पाद हटाएँ',
    btnCloseSearch: 'खोज बंद करें',
    searchPlaceholder: 'बारकोड या उत्पाद नाम से खोजें...',
    searching: 'Supabase में उत्पाद खोजे जा रहे हैं...',
    noSearchMatches: 'कोई मेल खाता उत्पाद नहीं मिला।',
    emptyAssigned: 'अभी कोई उत्पाद नहीं जोड़ा गया है।',
    colSelect: 'चुनें',
    colBarcode: 'बारकोड',
    colName: 'उत्पाद का नाम',
    colOrigin: 'मूल देश',
    colPrice: 'कीमत (₪)',
    colSpecialPrice: 'विशेष कीमत (₪)',
    colCost: 'लागत (₪)',
    colStock: 'स्टॉक में आइटम',
    badgePending: 'लंबित ("उत्पाद जोड़ें" पर क्लिक करें)',
    badgeAlreadyAssigned: 'पहले से जुड़ा हुआ',
    badgeOutOfStock: 'स्टॉक समाप्त',
    badgeOosHidden: 'स्टॉक समाप्त (होमपेज पर छिपा हुआ)',
    msgAddedSuccess: 'चयनित उत्पाद सफलतापूर्वक इस सप्ताह स्टॉक में वापस अनुभाग में जोड़ दिए गए हैं।',
    msgNoPending: 'कृपया कम से कम एक उत्पाद चुनें।',
    msgNoSelectedRemove: 'कृपया हटाने के लिए कम से कम एक उत्पाद चुनें।',
    msgOutOfStockBlock: 'स्टॉक समाप्त उत्पाद नहीं जोड़े जा सकते।',
    msgDuplicateBlock: 'यह उत्पाद पहले से जुड़ा हुआ है।',
    confirmRemoveTitle: 'स्टॉक में वापस अनुभाग से हटाएँ',
    confirmRemoveBody: 'क्या आप वाकई चयनित उत्पादों को इस सप्ताह स्टॉक में वापस अनुभाग से हटाना चाहते हैं?',
    confirmBtn: 'पुष्टि करें',
    cancelBtn: 'रद्द करें',
    pendingNote: '{count} लंबित उत्पाद — "उत्पाद जोड़ें" पर क्लिक करने के बाद ही होमपेज पर दिखेंगे।',
    btnClearPending: 'लंबित साफ़ करें',
    btnSelect: 'चुनें',
    btnSelected: 'चयनित'
  },
  si: {
    sectionTitle: 'මෙම සතියේ තොගයට නැවත පැමිණි',
    productsWord: 'භාණ්ඩ',
    btnSearch: 'භාණ්ඩ සොයන්න',
    btnAdd: 'භාණ්ඩ එක් කරන්න',
    btnRemove: 'භාණ්ඩ ඉවත් කරන්න',
    btnCloseSearch: 'සෙවුම වසන්න',
    searchPlaceholder: 'බාර්කෝඩ් හෝ භාණ්ඩ නාමයෙන් සොයන්න...',
    searching: 'Supabase හි භාණ්ඩ සොයමින්...',
    noSearchMatches: 'ගැලපෙන භාණ්ඩ හමු නොවීය.',
    emptyAssigned: 'දැනට කිසිදු භාණ්ඩයක් පවරා නොමැත.',
    colSelect: 'තෝරන්න',
    colBarcode: 'බාර්කෝඩ්',
    colName: 'භාණ්ඩයේ නම',
    colOrigin: 'නිෂ්පාදිත රට',
    colPrice: 'මිල (₪)',
    colSpecialPrice: 'විශේෂ මිල (₪)',
    colCost: 'පිරිවැය (₪)',
    colStock: 'තොගයේ ඇති ප්‍රමාණය',
    badgePending: 'සුරැකීමට නියමිත ("භාණ්ඩ එක් කරන්න" ක්ලික් කරන්න)',
    badgeAlreadyAssigned: 'දැනටමත් පවරා ඇත',
    badgeOutOfStock: 'තොග අවසන්',
    badgeOosHidden: 'තොග අවසන් (මුල් පිටුවේ සඟවා ඇත)',
    msgAddedSuccess: 'තෝරාගත් භාණ්ඩ සාර්ථකව එක් කරන ලදී.',
    msgNoPending: 'කරුණාකර අවම වශයෙන් එක් භාණ්ඩයක්වත් තෝරන්න.',
    msgNoSelectedRemove: 'කරුණාකර ඉවත් කිරීමට අවම වශයෙන් එක් භාණ්ඩයක්වත් තෝරන්න.',
    msgOutOfStockBlock: 'තොග අවසන් භාණ්ඩ එක් කළ නොහැක.',
    msgDuplicateBlock: 'මෙම භාණ්ඩය දැනටමත් එක් කර ඇත.',
    confirmRemoveTitle: 'භාණ්ඩ ඉවත් කරන්න',
    confirmRemoveBody: 'තෝරාගත් භාණ්ඩ මෙම කොටසෙන් ඉවත් කිරීමට ඔබට විශ්වාසද?',
    confirmBtn: 'තහවුරු කරන්න',
    cancelBtn: 'අවලංගු කරන්න',
    pendingNote: 'තෝරාගත් භාණ්ඩ {count} ක් — සුරැකීමෙන් පසුව මුල් පිටුවේ දිස්වේ.',
    btnClearPending: 'තෝරාගත් ඒවා මකන්න',
    btnSelect: 'තෝරන්න',
    btnSelected: 'තෝරාගත්'
  }
};

function tbis(key, vars = null) {
  const lang = state.lang || 'en';
  const dict = ADMIN_BIS_I18N[lang] || ADMIN_BIS_I18N.en;
  let str = dict[key] !== undefined ? dict[key] : (ADMIN_BIS_I18N.en[key] ?? key);
  if (vars && typeof vars === 'object') {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return str;
}

function getCookie(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + escaped + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : '';
}

function setCookie(name, value, days = 365) {
  const maxAge = Math.max(0, Math.floor(days * 86400));
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

const KITCHEN_ORDER = ['philippines', 'thailand', 'india', 'sri-lanka'];

const KITCHEN_PATH_TO_SLUG = {
  '/ph': 'philippines',
  '/th': 'thailand',
  '/in': 'india',
  '/lk': 'sri-lanka'
};

const KITCHEN_SLUG_TO_PATH = {
  philippines: '/ph',
  thailand: '/th',
  india: '/in',
  'sri-lanka': '/lk'
};

const REGION_FLAG_URLS = {
  philippines: 'images/flags/philippines.png',
  thailand: 'images/flags/thailand.png',
  india: 'images/flags/india.svg',
  'sri-lanka': 'images/flags/sri-lanka.png'
};

const WHATSAPP_GREETINGS = {
  philippines: 'Kumusta Dinu, gusto ko pong umorder sa Filipino store:',
  tl: 'Kumusta Dinu, gusto ko pong umorder sa Filipino store:',
  thailand: 'สวัสดี Dinu ฉันต้องการสั่งซื้อสินค้าไทย:',
  th: 'สวัสดี Dinu ฉันต้องการสั่งซื้อสินค้าไทย:',
  india: 'नमस्ते Dinu, मैं भारतीय ग्रोसरी ऑर्डर करना चाहता/चाहती हूँ:',
  hi: 'नमस्ते Dinu, मैं भारतीय ग्रोसरी ऑर्डर करना चाहता/चाहती हूँ:',
  'sri-lanka': 'ආයුබෝවන් Dinu, මට ශ්‍රී ලාංකික භාණ්ඩ ඇණවුම් කිරීමට අවශ්‍යයි:',
  si: 'ආයුබෝවන් Dinu, මට ශ්‍රී ලාංකික භාණ්ඩ ඇණවුම් කිරීමට අවශ්‍යයි:',
  he: 'היי דינו, אשמח להזמין משלוח:',
  en: "Hi Dinu, I'd like to order:"
};

function getSupportDetails() {
  const cfg = state.paymentConfig || {};
  const zone0 = (state.shippingZones && state.shippingZones[0]) || {};
  const freeZone = (state.shippingZones || []).find((z) => Number(z.free_threshold_ils) > 0) || zone0;
  return {
    cutoff: cfg.order_cutoff_time || '14:00',
    freeThreshold: Number(freeZone.free_threshold_ils || cfg.free_delivery_threshold_ils || 250),
    email: cfg.support_email || 'support@dinumarket.co.il',
    phoneDisplay: cfg.support_phone || '054-812-4900',
    whatsappE164: String(cfg.whatsapp_e164 || '972548124900').replace(/\D/g, '') || '972548124900'
  };
}

function getWhatsAppUrl(contextKey, customText) {
  const { whatsappE164 } = getSupportDetails();
  const key = contextKey || (state.currentView === 'region' && state.activeRegionPage ? state.activeRegionPage : state.lang) || 'en';
  const greeting = customText || WHATSAPP_GREETINGS[key] || WHATSAPP_GREETINGS[state.lang] || WHATSAPP_GREETINGS.en;
  return `https://wa.me/${whatsappE164}?text=${encodeURIComponent(greeting)}`;
}

const KITCHEN_STOREFRONTS = {
  philippines: {
    slug: 'philippines',
    path: '/ph',
    name: 'Philippines',
    nativeName: 'Pilipinas',
    lang: 'tl',
    langButtonLabel: 'Filipino',
    tintClass: 'kitchen-ph',
    badgeTintClass: 'tint-philippines',
    softBg: 'var(--dm-ph-soft)',
    tintColor: 'var(--dm-ph)',
    cardHeadline: 'Lasang bahay, dito sa Israel.',
    cardSubcopy: 'Your Sunday sinigang, Lucky Me pancit canton & Silver Swan sawsawan — delivered Friday.',
    cardCta: 'Mamili sa Filipino store →',
    heroBadge: 'TINDAHAN NG PINOY · PHILIPPINES',
    heroTitle: {
      tl: 'Lasang bahay, dito sa Israel.',
      en: 'Taste of home, right here in Israel.',
      he: 'הטעם של הבית בפיליפינים, אצלכם מחר בדלת.'
    },
    heroSubcopy: {
      tl: 'Pang-Sunday sinigang, Lucky Me pancit canton, Silver Swan toyo at paboritong merienda — nasa bodega na sa Israel at ihahatid bukas.',
      en: 'Your Sunday sinigang, Lucky Me pancit canton, Silver Swan sawsawan and day-off merienda — stocked in Israel and at your door tomorrow.',
      he: 'כל המוצרים האהובים מהמטבח הפיליפיני — Silver Swan, Lucky Me, חטיפי מריינדה ומרכיבים לסיניגנג במשלוח מהיר לכל הארץ.'
    },
    shopBtnLabel: {
      tl: 'Mamili ngayon',
      en: 'Shop now',
      he: 'לקנייה בחנות'
    },
    whatsappBtnLabel: {
      tl: 'Umorder sa WhatsApp',
      en: 'Order on WhatsApp',
      he: 'הזמנה בוואטסאפ'
    },
    packshots: [],
    aislesHeading: {
      tl: 'Mamili ayon sa pasilyo',
      en: 'Shop the Filipino aisles',
      he: 'קנייה לפי מחלקות המטבח הפיליפיני'
    },
    aisles: [
      { id: 'pancit', name: 'Pancit & noodles', brands: 'Lucky Me, Payless, bihon & canton', categories: ['instant-foods', 'pantry'] },
      { id: 'sawsawan', name: 'Sawsawan', brands: 'Silver Swan, Datu Puti, Mang Tomas, UFC', categories: ['sauce-seasoning'] },
      { id: 'merienda', name: 'Merienda', brands: 'SkyFlakes, Boy Bawang, Regent, Oishi', categories: ['snacks'] },
      { id: 'ube', name: 'Ube & matamis', brands: 'Ube halaya, halo-halo jars & polvoron', categories: ['sweets'] },
      { id: 'delata', name: 'De lata & bigas', brands: 'Century Tuna, Argentina, jasmine rice', categories: ['canned-jarred-goods', 'pantry'] },
      { id: 'sinigang', name: 'Sinigang kit', brands: 'Knorr sampalok, gabi mix & patis', categories: ['sauce-seasoning', 'instant-foods'] }
    ],
    favouritesHeading: {
      tl: 'Mga paborito sa kusina',
      en: 'Filipino kitchen favourites',
      he: 'הנמכרים ביותר מהפיליפינים'
    },
    giftBand: {
      eyebrow: 'PADALA CARE PACKAGE · ISRAEL DELIVERY',
      title: 'Padala box',
      copy: 'Send a day-off care box packed with Silver Swan, Lucky Me, Boy Bawang and a handwritten note to a friend anywhere in Israel.',
      cta: 'Send a Padala box →',
      whatsappText: 'Kumusta Dinu, gusto ko pong magpadala ng Padala gift box sa kaibigan ko sa Israel:'
    }
  },
  thailand: {
    slug: 'thailand',
    path: '/th',
    name: 'Thailand',
    nativeName: 'ประเทศไทย',
    lang: 'th',
    langButtonLabel: 'ไทย',
    tintClass: 'kitchen-th',
    badgeTintClass: 'tint-thailand',
    softBg: 'var(--dm-th-soft)',
    tintColor: 'var(--dm-th)',
    cardHeadline: 'รสชาติบ้านเรา ส่งถึงอิสราเอล',
    cardSubcopy: 'Mama tom yum, Mae Ploy curry pastes, Chaokoh coconut milk & Thai Hom Mali rice.',
    cardCta: 'เข้าสู่ร้านของชำไทย →',
    heroBadge: 'ครัวไทยในอิสราเอล · THAILAND',
    heroTitle: {
      th: 'รสชาติบ้านเรา ส่งถึงอิสราเอล',
      en: "Our home's taste, delivered across Israel.",
      he: 'הטעם האמיתי של תאילנד, מחר אצלכם בדלת.'
    },
    heroSubcopy: {
      th: 'มาม่าต้มยำกุ้ง พริกแกงแม่พลอย กะทิชาวเกาะ น้ำปลาแท้ และข้าวหอมมะลิ พร้อมส่งจากคลังในอิสราเอลถึงหน้าบ้านพรุ่งนี้',
      en: 'Mama tom yum noodles, Mae Ploy curry pastes, Chaokoh coconut milk and Hom Mali jasmine rice — ready in our Israel warehouse for tomorrow.',
      he: 'אטריות Mama, משחות קארי Mae Ploy, חלב קוקוס, רוטב דגים ואורז יסמין תאילנדי — במלאי בישראל למשלוח מהיר.'
    },
    shopBtnLabel: {
      th: 'ช้อปสินค้าเลย',
      en: 'Shop now',
      he: 'לקנייה בחנות'
    },
    whatsappBtnLabel: {
      th: 'สั่งทาง WhatsApp',
      en: 'Order on WhatsApp',
      he: 'הזמנה בוואטסאפ'
    },
    packshots: [],
    aislesHeading: {
      th: 'เลือกช้อปตามมุมโปรดคนไทย',
      en: 'Shop the Thai kitchen aisles',
      he: 'קנייה לפי מחלקות המטבח התאילנדי'
    },
    aisles: [
      { id: 'mama', name: 'Mama & sen lek', brands: 'Mama tom yum, WaiWai, rice stick & glass noodles', categories: ['instant-foods', 'pantry'] },
      { id: 'gaeng', name: 'Khrueang gaeng & kati', brands: 'Mae Ploy, Lobo, Chaokoh & Aroy-D coconut', categories: ['sauce-seasoning', 'canned-jarred-goods'] },
      { id: 'nampla', name: 'Nam pla & wok sauces', brands: 'Squid Brand, Healthy Boy, Golden Mountain, Pantai', categories: ['sauce-seasoning'] },
      { id: 'somtam', name: 'Som tam pantry', brands: 'Palm sugar, tamarind paste, roasted chili & lime', categories: ['pantry', 'sauce-seasoning'] },
      { id: 'hommali', name: 'Khao hom mali', brands: 'Thai Hom Mali jasmine rice & glutinous sticky rice', categories: ['pantry'] },
      { id: 'chatramue', name: 'Khanom & Cha Thai', brands: 'ChaTraMue Thai tea, Tao Kae Noi & Koh-Kae', categories: ['drinks', 'snacks'] }
    ],
    favouritesHeading: {
      th: 'สินค้ายอดฮิตประจำครัวไทย',
      en: 'Thai kitchen favourites',
      he: 'המועדפים מהמטבח התאילנדי'
    },
    giftBand: {
      eyebrow: 'THAI CARE PACKAGE · ISRAEL DELIVERY',
      title: 'Klong Khong Fak (Thai Care Box)',
      copy: 'Send a comfort box of Mama noodles, ChaTraMue Thai tea and crunchy snacks with a note to friends anywhere in Israel.',
      cta: 'Send a Thai box →',
      whatsappText: 'สวัสดี Dinu ฉันต้องการส่งกล่องของฝากไทยให้เพื่อนในอิสราเอล:'
    }
  },
  india: {
    slug: 'india',
    path: '/in',
    name: 'India',
    nativeName: 'भारत',
    lang: 'hi',
    langButtonLabel: 'हिन्दी',
    tintClass: 'kitchen-in',
    badgeTintClass: 'tint-india',
    softBg: 'var(--dm-in-soft)',
    tintColor: 'var(--dm-in)',
    cardHeadline: 'घर का स्वाद, अब इज़राइल में।',
    cardSubcopy: "Evening chai with Haldiram's Gorus & Rusky, Lal Qilla 5kg basmati, Gulab Jamun & natural gur.",
    cardCta: 'भारतीय स्टोर देखें →',
    heroBadge: 'भारतीय रसोई · INDIA',
    heroTitle: {
      hi: 'घर का स्वाद, अब इज़राइल में।',
      en: 'Taste of home, now in Israel.',
      he: 'הטעם של הודו, אצלכם בבית כבר מחר.'
    },
    heroSubcopy: {
      hi: 'शाम की चाय के लिए हल्दीराम बिस्किट और रस्क, लाल किला बासमती चावल, गुलाब जामुन और शुद्ध गुड़ — इज़राइल में कल आपके दरवाज़े पर।',
      en: "Evening chai with Haldiram's Gorus & Rusky atta toast, Lal Qilla 5kg sella basmati, Gulab Jamun and unrefined gur — at your door tomorrow.",
      he: 'ביסקוויטים וחטיפי Haldiram’s לצ׳אי של אחר הצהריים, אורז בסמטי Lal Qilla 5 ק״ג, גולאב ג׳אמון וג׳אגרי טבעי במשלוח מהיר.'
    },
    shopBtnLabel: {
      hi: 'अभी खरीदें',
      en: 'Shop now',
      he: 'לקנייה בחנות'
    },
    whatsappBtnLabel: {
      hi: 'WhatsApp पर ऑर्डर करें',
      en: 'Order on WhatsApp',
      he: 'הזמנה בוואטסאפ'
    },
    packshots: [],
    aislesHeading: {
      hi: 'अपनी पसंद की गली चुनें',
      en: 'Shop the Indian kitchen aisles',
      he: 'קנייה לפי מחלקות המטבח ההודי'
    },
    aisles: [
      { id: 'namkeen', name: 'Chai-time & namkeen', brands: "Haldiram's Gorus, Rusky atta toast, Parle-G & bhujia", categories: ['snacks', 'sweets'] },
      { id: 'mithai', name: 'Mithai & gur', brands: "Haldiram's Gulab Jamun, soan papdi & Flavorz jaggery", categories: ['canned-jarred-goods', 'pantry', 'sweets'] },
      { id: 'basmati', name: 'Basmati, atta & dal', brands: 'Lal Qilla 5kg sella, chakki atta, toor & chana dal', categories: ['pantry'] },
      { id: 'masala', name: 'Masala & tadka', brands: 'MDH, Everest, whole garam masala, jeera & hing', categories: ['sauce-seasoning'] },
      { id: 'achaar', name: 'Achaar, chutney & papad', brands: "Mother's Recipe mango pickle, Lijjat papad & ghee", categories: ['canned-jarred-goods', 'sauce-seasoning'] },
      { id: 'chai', name: 'Masala chai & sharbat', brands: 'Wagh Bakri, Taj Mahal, Rooh Afza & cardamom tea', categories: ['drinks'] }
    ],
    favouritesHeading: {
      hi: 'भारतीय रसोई की पहली पसंद',
      en: 'Indian kitchen favourites',
      he: 'הנמכרים ביותר מהודו'
    },
    giftBand: {
      eyebrow: 'MITHAI & CHAI CARE BOX · ISRAEL DELIVERY',
      title: 'Mithai & Chai Gift Box',
      copy: "Send Haldiram's Gulab Jamun, crunchy Gorus cookies and natural jaggery cubes with a personal note anywhere in Israel.",
      cta: 'Send a Mithai box →',
      whatsappText: 'नमस्ते Dinu, मैं अपने दोस्त के लिए इज़राइल में मिठाई गिफ्ट बॉक्स भेजना चाहता/चाहती हूँ:'
    }
  },
  'sri-lanka': {
    slug: 'sri-lanka',
    path: '/lk',
    name: 'Sri Lanka',
    nativeName: 'ශ්‍රී ලංකාව',
    lang: 'si',
    langButtonLabel: 'සිංහල',
    tintClass: 'kitchen-lk',
    badgeTintClass: 'tint-sri-lanka',
    softBg: 'var(--dm-lk-soft)',
    tintColor: 'var(--dm-lk)',
    cardHeadline: 'ගෙදර රසය, ඊශ්‍රායලයේදී.',
    cardSubcopy: 'Sunday rice & curry with Maliban biscuits, Ceylon kahata tea, katta sambol & roasted thuna paha.',
    cardCta: 'ශ්‍රී ලාංකික කඩේට →',
    heroBadge: 'අපේ ලංකා කඩේ · SRI LANKA',
    heroTitle: {
      si: 'ගෙදර රසය, ඊශ්‍රායලයේදී.',
      en: 'Taste of home, here in Israel.',
      he: 'הטעם של סרי לנקה, אצלכם בדלת מחר.'
    },
    heroSubcopy: {
      si: 'ඉරිදා බත් සහ ව්‍යංජන සඳහා Maliban බිස්කට්, සිලෝන් තේ, කට්ට සම්බෝල, බැදපු තුනපහ සහ කීරි සම්බා — හෙටම ඔබේ නිවසට.',
      en: 'Your Sunday rice and curry table — Maliban Lemon Puff, Ceylon kahata tea, katta sambol and roasted curry powder delivered tomorrow.',
      he: 'תה ציילון אמיתי, ביסקוויטים של Maliban, סמבול, תבליני קארי קלויים וחלב קוקוס מסרי לנקה במשלוח לכל רחבי ישראל.'
    },
    shopBtnLabel: {
      si: 'දැන් මිලදී ගන්න',
      en: 'Shop now',
      he: 'לקנייה בחנות'
    },
    whatsappBtnLabel: {
      si: 'WhatsApp මගින් ඇණවුම් කරන්න',
      en: 'Order on WhatsApp',
      he: 'הזמנה בוואטסאפ'
    },
    packshots: [],
    aislesHeading: {
      si: 'අපේ කඩේ අංශ අනුව තෝරන්න',
      en: 'Shop the Sri Lankan aisles',
      he: 'קנייה לפי מחלקות המטבח הסרי לנקי'
    },
    aisles: [
      { id: 'shorteats', name: 'Biscuits & short-eats', brands: 'Maliban Lemon Puff, Munchee Cream Cracker & murukku', categories: ['snacks', 'sweets'] },
      { id: 'samba', name: 'Samba haal & hoppers', brands: 'Keeri Samba, red raw rice, string hopper & appa flour', categories: ['pantry'] },
      { id: 'thunapaha', name: 'Thuna paha & badapu', brands: 'McCurrie, Wijaya roasted curry powder, goraka & pandan', categories: ['sauce-seasoning'] },
      { id: 'sambol', name: 'Sambol & moju jars', brands: 'MD katta sambol, seeni sambol, brinjal moju & Maldive fish', categories: ['canned-jarred-goods', 'sauce-seasoning'] },
      { id: 'polkiri', name: 'Pol kiri & kithul', brands: 'Maggi coconut milk powder, kithul treacle & hakuru', categories: ['pantry', 'sweets'] },
      { id: 'ceylontea', name: 'Ceylon kahata & EGB', brands: 'Dilmah, Zesta kahata, Elephant House ginger beer & Milo', categories: ['drinks'] }
    ],
    favouritesHeading: {
      si: 'අපේ ජනප්‍රියම භාණ්ඩ',
      en: 'Sri Lankan kitchen favourites',
      he: 'המועדפים מסרי לנקה'
    },
    giftBand: {
      eyebrow: 'GEDARA CARE PACKAGE · ISRAEL DELIVERY',
      title: 'Gedara Tea-Time Box',
      copy: 'Send Maliban biscuits, Ceylon tea and sweet jaggery treats with a personal note to a friend anywhere in Israel.',
      cta: 'Send a Gedara box →',
      whatsappText: 'ආයුබෝවන් Dinu, මට ඊශ්‍රායලයේ මිතුරෙකුට Gedara තෑගි පෙට්ටියක් යැවීමට අවශ්‍යයි:'
    }
  }
};

const I18N_DICTIONARY = {
  en: {
    sign_in_register: 'Sign In',
    admin_dashboard: 'Admin',
    basket_label: 'Basket',
    search_placeholder: "Lucky Me, Mama, Haldiram's, Silver Swan, Maliban...",
    search_btn: 'Search',
    clear_all_filters: 'Clear all filters',
    all_4_regions: 'All Products',
    filter_authentic: 'Warehouse Photographed Items',
    filter_in_stock: 'In Stock Only',
    filter_on_sale: 'Special Offers',
    filter_dept_title: 'Aisle / Category',
    filter_subcat_title: 'Subcategory',
    filter_dietary_title: 'Dietary',
    filter_brand_title: 'Brand',
    filter_max_price: 'Max Price (₪ ILS):',
    sort_by_label: 'Sort by:',
    all_products_heading: 'All Products',
    add_to_basket: 'Add to Basket',
    in_basket: 'in basket',
    in_stock: 'In stock',
    out_of_stock: 'Out of stock',
    demo_customer_btn: 'Demo Customer',
    admin_dashboard_btn: 'Admin Dashboard',
    whatsapp_label: 'WhatsApp',
    home_hero_heading: 'A taste of home, delivered to your door.',
    home_hero_subtext: 'Your favorite Asian groceries, right here in Israel.',
    home_browse_all_btn: 'Shop all products',
    home_back_in_stock_title: 'Back in stock this week',
    home_back_in_stock_lead: 'Your favourite products are back! Stock up on the tastes you love while supplies last.',
    home_view_full_shop_btn: 'View full shop →',
    footer_tagline: '4 KITCHENS · DELIVERED IN ISRAEL',
    footer_email_label: 'Email:',
    footer_phone_label: 'Phone / SMS:',
    footer_support_hours: '(Sun–Thu, 08:30–18:00)',
    order_on_whatsapp: 'Order on WhatsApp',
    footer_care_heading: 'Customer Care & Policies',
    footer_link_about: 'About Dinu Market',
    footer_link_contact: 'Contact & Support Hours',
    footer_link_shipping: 'Israel Delivery Zones & Cutoffs',
    footer_link_returns: 'Returns & Refunds Policy',
    footer_link_privacy: 'Privacy & Cookie Policy',
    footer_link_terms: 'Terms & Conditions',
    footer_vat_heading: 'VAT, Dietary & Payments',
    footer_vat_copy: 'All prices are displayed in Israeli New Shekels (₪ ILS) and include 18% Israeli VAT (כולל מע״מ). Browse authentic groceries from four home kitchens.',
    footer_payments_copy: 'Accepted payments: Visa · Mastercard · American Express · Isracard · Bit · Apple Pay · Google Pay',
    footer_copyright: '© 2026 Dinu Market Israel Ltd. Domestic delivery across Israel only.',
    footer_pci_note: 'All prices in ₪ ILS include 18% VAT · PCI-DSS Level 1 tokenized checkout',
    all_categories_pill: 'All',
    all_products_btn: 'All Products',
    nav_home: 'Home',
    nav_shop_by_country: 'Shop by Country',
    nav_categories: 'Categories',
    nav_all_products: 'All Products',
    nav_all_regions: 'All regions',
    categories: {
      'shop-by-region': 'Shop by Kitchen',
      sweets: 'Sweets',
      snacks: 'Snacks',
      pantry: 'Pantry',
      drinks: 'Drinks',
      'canned-jarred-goods': 'Canned & Jarred Goods',
      'sauce-seasoning': 'Sauce & Seasoning',
      'instant-foods': 'Instant Foods'
    },
    regions: {
      philippines: 'Philippines',
      thailand: 'Thailand',
      india: 'India',
      'sri-lanka': 'Sri Lanka'
    }
  },
  he: {
    sign_in_register: 'התחברות',
    admin_dashboard: 'ניהול',
    basket_label: 'סל',
    search_placeholder: 'חיפוש Lucky Me, Mama, Haldiram’s, Silver Swan, Maliban...',
    search_btn: 'חיפוש',
    clear_all_filters: 'נקה מסננים',
    all_4_regions: 'כל 4 המטבחים',
    filter_authentic: 'מוצרים במלאי מצולם',
    filter_in_stock: 'במלאי בלבד',
    filter_on_sale: 'במבצע',
    filter_dept_title: 'מחלקה',
    filter_subcat_title: 'תת-קטגוריה',
    filter_dietary_title: 'תזונה וכשרות',
    filter_brand_title: 'מותג',
    filter_max_price: 'מחיר מקסימלי (₪):',
    sort_by_label: 'מיון לפי:',
    all_products_heading: 'כל מוצרי Dinu Market',
    add_to_basket: 'הוסף לסל',
    in_basket: 'בסל',
    in_stock: 'במלאי',
    out_of_stock: 'אזל מהמלאי',
    demo_customer_btn: 'לקוח לדוגמה',
    admin_dashboard_btn: 'לוח ניהול',
    whatsapp_label: 'וואטסאפ',
    home_hero_heading: 'טעם של בית, במשלוח עד הדלת.',
    home_hero_subtext: 'המוצרים האסייתיים האהובים עליכם, ממש כאן בישראל.',
    home_browse_all_btn: 'לקניית כל המוצרים',
    home_back_in_stock_title: 'חזר למלאי השבוע',
    home_back_in_stock_lead: 'המוצרים האהובים עליכם חזרו! הצטיידו בטעמים שאתם אוהבים כל עוד המלאי קיים.',
    home_view_full_shop_btn: 'לכל החנות ←',
    nav_home: 'דף הבית',
    nav_shop_by_country: 'קנייה לפי מדינה',
    nav_categories: 'קטגוריות',
    nav_all_products: 'כל המוצרים',
    nav_all_regions: 'כל האזורים',
    footer_tagline: '4 מטבחים · משלוחים בכל רחבי ישראל',
    footer_email_label: 'אימייל:',
    footer_phone_label: 'טלפון / SMS:',
    footer_support_hours: '(א׳–ה׳, 08:30–18:00)',
    order_on_whatsapp: 'הזמנה בוואטסאפ',
    footer_care_heading: 'שירות לקוחות ומדיניות',
    footer_link_about: 'אודות דינו מרקט',
    footer_link_contact: 'יצירת קשר ושעות פעילות',
    footer_link_shipping: 'אזורי משלוח בישראל וזמני הזמנה',
    footer_link_returns: 'מדיניות החזרות וביטולים',
    footer_link_privacy: 'מדיניות פרטיות וקובצי Cookie',
    footer_link_terms: 'תקנון ותנאי שימוש',
    footer_vat_heading: 'מע״מ, כשרות ותשלומים',
    footer_vat_copy: 'כל המחירים באתר מוצגים בשקלים חדשים (₪) וכוללים 18% מע״מ כחוק. מבחר מוצרי מזון אותנטיים מארבעה מטבחים עם סימון תזונתי מלא בעברית.',
    footer_payments_copy: 'אמצעי תשלום: ויזה · מאסטרקארד · אמריקן אקספרס · ישראכרט · Bit · Apple Pay · Google Pay',
    footer_copyright: '© 2026 דינו מרקט ישראל בע״מ. משלוחים לכל רחבי ישראל בלבד.',
    footer_pci_note: 'כל המחירים בש״ח כוללים 18% מע״מ · סליקה מאובטחת בתקן PCI-DSS רמה 1',
    all_categories_pill: 'הכל',
    all_products_btn: 'כל המוצרים',
    categories: {
      'shop-by-region': 'לפי מטבח',
      sweets: 'ממתקים וקינוחים',
      snacks: 'חטיפים מלוחים',
      pantry: 'מזווה ואורז',
      drinks: 'משקאות ותה',
      'canned-jarred-goods': 'שימורים וצנצנות',
      'sauce-seasoning': 'רטבים ותבלינים',
      'instant-foods': 'נודלס ואוכל מהיר'
    },
    regions: {
      philippines: 'הפיליפינים',
      thailand: 'תאילנד',
      india: 'הודו',
      'sri-lanka': 'סרי לנקה'
    }
  },
  hi: {
    sign_in_register: 'साइन इन',
    admin_dashboard: 'एडमिन',
    basket_label: 'टोकरी',
    search_placeholder: 'Haldiram’s, Lal Qilla बासमती, Rusky, Gulab Jamun, गुड़ खोजें...',
    search_btn: 'खोजें',
    clear_all_filters: 'सभी फ़िल्टर हटाएं',
    all_4_regions: 'सभी 4 रसोई',
    filter_authentic: 'असली स्टोर आइटम',
    filter_in_stock: 'केवल स्टॉक में',
    filter_on_sale: 'विशेष छूट',
    filter_dept_title: 'गली / श्रेणी',
    filter_subcat_title: 'उप-श्रेणी',
    filter_dietary_title: 'आहार',
    filter_brand_title: 'ब्रांड',
    filter_max_price: 'अधिकतम मूल्य (₪ ILS):',
    sort_by_label: 'क्रमबद्ध करें:',
    all_products_heading: 'सभी Dinu Market उत्पाद',
    add_to_basket: 'टोकरी में डालें',
    in_basket: 'टोकरी में',
    in_stock: 'स्टॉक में',
    out_of_stock: 'स्टॉक समाप्त',
    home_hero_heading: 'घर का स्वाद, आपके दरवाज़े तक।',
    home_hero_subtext: 'आपका पसंदीदा एशियाई किराना, अब इज़राइल में।',
    home_browse_all_btn: 'सभी उत्पाद खरीदें',
    nav_home: 'होम',
    nav_shop_by_country: 'देश के अनुसार खरीदें',
    nav_categories: 'श्रेणियाँ',
    nav_all_products: 'सभी उत्पाद',
    nav_all_regions: 'सभी क्षेत्र',
    categories: {
      'shop-by-region': 'रसोई के अनुसार',
      sweets: 'मिठाइयाँ',
      snacks: 'नाश्ता और स्नैक्स',
      pantry: 'पैंट्री और अनाज',
      drinks: 'पेय पदार्थ',
      'canned-jarred-goods': 'डिब्बाबंद सामान',
      'sauce-seasoning': 'सॉस और मसाले',
      'instant-foods': 'इंस्टेंट फूड्स'
    },
    regions: {
      philippines: 'फिलीपींस',
      thailand: 'थाईलैंड',
      india: 'भारत',
      'sri-lanka': 'श्रीलंका'
    }
  },
  th: {
    sign_in_register: 'เข้าสู่ระบบ',
    admin_dashboard: 'ผู้ดูแล',
    basket_label: 'ตะกร้า',
    search_placeholder: 'ค้นหา มาม่า, แม่พลอย, กะทิชาวเกาะ, ข้าวหอมมะลิ, น้ำปลา...',
    search_btn: 'ค้นหา',
    clear_all_filters: 'ล้างตัวกรองทั้งหมด',
    all_4_regions: 'ครบทั้ง 4 ครัว',
    filter_authentic: 'สินค้าพร้อมส่งในคลัง',
    filter_in_stock: 'มีสินค้าเท่านั้น',
    filter_on_sale: 'โปรโมชั่น',
    filter_dept_title: 'หมวดหมู่',
    filter_subcat_title: 'หมวดหมู่ย่อย',
    filter_dietary_title: 'โภชนาการ',
    filter_brand_title: 'แบรนด์',
    filter_max_price: 'ราคาสูงสุด (₪ ILS):',
    sort_by_label: 'เรียงตาม:',
    all_products_heading: 'สินค้าทั้งหมด',
    add_to_basket: 'เพิ่มลงตะกร้า',
    in_basket: 'ในตะกร้า',
    in_stock: 'มีสินค้า',
    out_of_stock: 'สินค้าหมด',
    home_hero_heading: 'รสชาติบ้านเกิด ส่งตรงถึงหน้าบ้านคุณ',
    home_hero_subtext: 'ของชำเอเชียที่คุณชื่นชอบ พร้อมส่งทั่วอิสราเอล',
    home_browse_all_btn: 'เลือกซื้อสินค้าทั้งหมด',
    nav_home: 'หน้าแรก',
    nav_shop_by_country: 'เลือกซื้อตามประเทศ',
    nav_categories: 'หมวดหมู่',
    nav_all_products: 'สินค้าทั้งหมด',
    nav_all_regions: 'ทุกภูมิภาค',
    categories: {
      'shop-by-region': 'เลือกตามครัว',
      sweets: 'ขนมหวาน',
      snacks: 'ขนมขบเคี้ยว',
      pantry: 'วัตถุดิบและข้าวสาร',
      drinks: 'เครื่องดื่มและชา',
      'canned-jarred-goods': 'อาหารกระป๋อง',
      'sauce-seasoning': 'ซอสและพริกแกง',
      'instant-foods': 'บะหมี่กึ่งสำเร็จรูป'
    },
    regions: {
      philippines: 'ฟิลิปปินส์',
      thailand: 'ไทย',
      india: 'อินเดีย',
      'sri-lanka': 'ศรีลังกา'
    }
  },
  si: {
    sign_in_register: 'පිවිසෙන්න',
    admin_dashboard: 'පරිපාලක',
    basket_label: 'බාස්කට්',
    search_placeholder: 'Maliban, සිලෝන් තේ, සම්බෝල, බාස්මතී සහල් හෝ හකුරු සොයන්න...',
    search_btn: 'සොයන්න',
    clear_all_filters: 'සියලු පෙරහන් ඉවත් කරන්න',
    all_4_regions: 'මුළුතැන්ගෙයි 4ම',
    filter_authentic: 'ගබඩාවේ ඇති භාණ්ඩ',
    filter_in_stock: 'තොගයේ ඇති පමණක්',
    filter_on_sale: 'වට්ටම් සහිත',
    filter_dept_title: 'අංශය',
    filter_subcat_title: 'උප කාණ්ඩය',
    filter_dietary_title: 'ආහාර වර්ගය',
    filter_brand_title: 'වෙළඳ නාමය',
    filter_max_price: 'උපරිම මිල (₪ ILS):',
    sort_by_label: 'පෙළගස්වන්න:',
    all_products_heading: 'සියලුම භාණ්ඩ',
    add_to_basket: 'බාස්කට්ටුවට',
    in_basket: 'බාස්කට්ටුවේ',
    in_stock: 'තොගයේ ඇත',
    out_of_stock: 'තොග අවසන්',
    home_hero_heading: 'ගෙදර රසය, ඔබේ දොරකඩටම.',
    home_hero_subtext: 'ඔබේ ප්‍රියතම ආසියානු ආහාර ද්‍රව්‍ය, දැන් ඊශ්‍රායලයේදී.',
    home_browse_all_btn: 'සියලුම භාණ්ඩ මිලදී ගන්න',
    nav_home: 'මුල් පිටුව',
    nav_shop_by_country: 'රට අනුව මිලදී ගන්න',
    nav_categories: 'කාණ්ඩ',
    nav_all_products: 'සියලුම භාණ්ඩ',
    nav_all_regions: 'සියලුම කලාප',
    categories: {
      'shop-by-region': 'රට අනුව',
      sweets: 'රසකැවිලි',
      snacks: 'කෙටි ආහාර',
      pantry: 'සහල් සහ පිටි',
      drinks: 'තේ සහ බීම',
      'canned-jarred-goods': 'ටින් සහ බෝතල් කළ',
      'sauce-seasoning': 'සෝස් සහ තුනපහ',
      'instant-foods': 'ක්ෂණික ආහාර'
    },
    regions: {
      philippines: 'පිලිපීනය',
      thailand: 'තායිලන්තය',
      india: 'ඉන්දියාව',
      'sri-lanka': 'ශ්‍රී ලංකාව'
    }
  },
  tl: {
    sign_in_register: 'Mag-Sign In',
    admin_dashboard: 'Admin',
    basket_label: 'Basket',
    search_placeholder: 'Maghanap ng Lucky Me, Silver Swan, Datu Puti, SkyFlakes, bigas...',
    search_btn: 'Hanapin',
    clear_all_filters: 'I-clear ang mga filter',
    all_4_regions: 'Lahat ng 4 na Kusina',
    filter_authentic: 'Mga Produktong Nasa Bodega',
    filter_in_stock: 'May Stock Lamang',
    filter_on_sale: 'Naka-Sale',
    filter_dept_title: 'Pasilyo / Kategorya',
    filter_subcat_title: 'Subkategorya',
    filter_dietary_title: 'Dietary',
    filter_brand_title: 'Brand / Tatak',
    filter_max_price: 'Pinakamataas na Presyo (₪ ILS):',
    sort_by_label: 'Ayusin ayon sa:',
    all_products_heading: 'Lahat ng Produkto',
    add_to_basket: 'Idagdag sa Basket',
    in_basket: 'sa basket',
    in_stock: 'May stock',
    out_of_stock: 'Ubos na',
    home_hero_heading: 'Lasang bahay, hatid hanggang pintuan mo.',
    home_hero_subtext: 'Mga paborito mong Asian groceries, dito mismo sa Israel.',
    home_browse_all_btn: 'Mamili ng lahat ng produkto',
    nav_home: 'Home',
    nav_shop_by_country: 'Mamili ayon sa Bansa',
    nav_categories: 'Mga Kategorya',
    nav_all_products: 'Lahat ng Produkto',
    nav_all_regions: 'Lahat ng rehiyon',
    categories: {
      'shop-by-region': 'Mamili ayon sa Kusina',
      sweets: 'Ube at Matamis',
      snacks: 'Merienda at Snacks',
      pantry: 'Bigas at Pantry',
      drinks: 'Mga Inumin',
      'canned-jarred-goods': 'De Lata at Garapon',
      'sauce-seasoning': 'Sawsawan at Pampalasa',
      'instant-foods': 'Pancit at Instant Noodles'
    },
    regions: {
      philippines: 'Pilipinas',
      thailand: 'Thailand',
      india: 'India',
      'sri-lanka': 'Sri Lanka'
    }
  }
};

const DEFAULT_LANGUAGE = 'en';
const SUPPORTED_LANGUAGES = {
  en: { code: 'en', label: 'English (EN)', short: 'EN', dir: 'ltr' },
  he: { code: 'he', label: 'עברית (HE)', short: 'עב', dir: 'rtl' },
  tl: { code: 'tl', label: 'Filipino (TL)', short: 'TL', dir: 'ltr' },
  th: { code: 'th', label: 'ไทย (TH)', short: 'TH', dir: 'ltr' },
  hi: { code: 'hi', label: 'हिन्दी (HI)', short: 'HI', dir: 'ltr' },
  si: { code: 'si', label: 'සිංහල (SI)', short: 'SI', dir: 'ltr' }
};

function normalizeLanguageCode(rawCode) {
  const code = String(rawCode || '').trim().toLowerCase();
  if (code && SUPPORTED_LANGUAGES[code] && I18N_DICTIONARY[code]) {
    return code;
  }
  return DEFAULT_LANGUAGE;
}

function getStoredLanguage() {
  try {
    const lsLang = window.localStorage ? window.localStorage.getItem('dinu_lang') : '';
    if (lsLang && SUPPORTED_LANGUAGES[lsLang] && I18N_DICTIONARY[lsLang]) {
      return lsLang;
    }
  } catch (err) {
    console.warn('[LanguageManager] localStorage read failed:', err?.message);
  }
  const cookieLang = getCookie('dinu_lang');
  if (cookieLang && SUPPORTED_LANGUAGES[cookieLang] && I18N_DICTIONARY[cookieLang]) {
    return cookieLang;
  }
  return DEFAULT_LANGUAGE;
}

function persistLanguage(langCode) {
  const safeLang = normalizeLanguageCode(langCode);
  try {
    if (window.localStorage) {
      window.localStorage.setItem('dinu_lang', safeLang);
    }
  } catch (err) {
    console.warn('[LanguageManager] localStorage write failed:', err?.message);
  }
  try {
    setCookie('dinu_lang', safeLang, 365);
  } catch (err) {
    console.warn('[LanguageManager] cookie write failed:', err?.message);
  }
  return safeLang;
}

function t(key) {
  const lang = normalizeLanguageCode(state.lang);
  const dict = I18N_DICTIONARY[lang] || I18N_DICTIONARY.en;
  return dict[key] || I18N_DICTIONARY.en[key] || key;
}

const ACCOUNT_I18N = {
  en: {
    page_title: 'My Dinu Market Account:',
    email: 'Email',
    role: 'Role',
    continue_shopping: '← Continue Shopping',
    sign_out: 'Sign Out',
    profile_heading: 'Profile & Default Delivery Address',
    full_name: 'Full Name',
    mobile_phone: 'Mobile Phone',
    default_address: 'Default Delivery Address',
    default_address_ph: 'Street, Building, Floor, Apt',
    city: 'City',
    postal_code: 'Postal Code',
    delivery_notes: 'Delivery Notes',
    delivery_notes_ph: 'Entrance code, ring bell, leave at door...',
    change_password: 'Change Password (Optional - leave blank to keep current)',
    new_password_ph: 'New password (min 8 chars)',
    marketing_opt_in: 'Receive promotional emails & new arrival updates',
    save_profile: 'Save Profile Changes',
    saved_addresses: 'Saved Delivery Addresses',
    delete_btn: 'Delete',
    add_new_address: 'Add New Delivery Address',
    addr_label: 'Label (Home/Office)',
    addr_label_default: 'Home',
    delivery_zone: 'Delivery Zone',
    city_req: 'City *',
    street_req: 'Street & Number *',
    floor_apt: 'Floor / Apt / Entrance Code',
    floor_apt_ph: 'Floor 2, Apt 5, Code 1122#',
    phone_req: 'Phone *',
    save_new_address: 'Save New Address',
    order_history: 'Order History & Live Tracking',
    no_orders: 'You have not placed any orders yet.',
    total: 'Total',
    payment: 'Payment',
    reorder_items: '↻ Reorder Items',
    view_order_details: 'Click to view full order details →',
    status_pending: 'Pending',
    status_paid: 'Paid',
    status_preparing: 'Preparing',
    status_out_for_delivery: 'Out for Delivery',
    status_delivered: 'Delivered',
    status_cancelled: 'Cancelled',
    status_confirmed: 'Confirmed',
    status_unpaid: 'Unpaid',
    status_refunded: 'Refunded',
    status_captured: 'Paid',
    status_test_paid: 'Test Paid'
  },
  he: {
    page_title: 'החשבון שלי בדינו מרקט:',
    email: 'אימייל',
    role: 'תפקיד',
    continue_shopping: 'המשך בקניות →',
    sign_out: 'התנתקות',
    profile_heading: 'פרופיל וכתובת משלוח ברירת מחדל',
    full_name: 'שם מלא',
    mobile_phone: 'טלפון נייד',
    default_address: 'כתובת משלוח ברירת מחדל',
    default_address_ph: 'רחוב, מספר בניין, קומה, דירה',
    city: 'עיר',
    postal_code: 'מיקוד',
    delivery_notes: 'הערות למשלוח',
    delivery_notes_ph: 'קוד כניסה, לצלצל בפעמון, להשאיר ליד הדלת...',
    change_password: 'שינוי סיסמה (אופציונלי — השאירו ריק כדי לשמור על הקיימת)',
    new_password_ph: 'סיסמה חדשה (לפחות 8 תווים)',
    marketing_opt_in: 'קבלת אימיילים על מבצעים ומוצרים חדשים',
    save_profile: 'שמירת שינויים בפרופיל',
    saved_addresses: 'כתובות משלוח שמורות',
    delete_btn: 'מחיקה',
    add_new_address: 'הוספת כתובת משלוח חדשה',
    addr_label: 'תווית (בית / משרד)',
    addr_label_default: 'בית',
    delivery_zone: 'אזור משלוח',
    city_req: 'עיר *',
    street_req: 'רחוב ומספר *',
    floor_apt: 'קומה / דירה / קוד כניסה',
    floor_apt_ph: 'קומה 2, דירה 5, קוד 1122#',
    phone_req: 'טלפון *',
    save_new_address: 'שמירת כתובת חדשה',
    order_history: 'היסטוריית הזמנות ומעקב חי',
    no_orders: 'עדיין לא ביצעתם הזמנות.',
    total: 'סה״כ',
    payment: 'תשלום',
    reorder_items: '↻ הזמנה חוזרת',
    view_order_details: 'לחצו לצפייה בפרטי ההזמנה המלאים ←',
    status_pending: 'ממתין',
    status_paid: 'שולם',
    status_preparing: 'בהכנה',
    status_out_for_delivery: 'בדרך ללקוח',
    status_delivered: 'נמסר',
    status_cancelled: 'בוטל',
    status_confirmed: 'אושר',
    status_unpaid: 'לא שולם',
    status_refunded: 'זוכה',
    status_captured: 'שולם',
    status_test_paid: 'תשלום בדיקה'
  },
  tl: {
    page_title: 'Aking Dinu Market Account:',
    email: 'Email',
    role: 'Tungkulin',
    continue_shopping: '← Magpatuloy sa Pamimili',
    sign_out: 'Mag-sign Out',
    profile_heading: 'Profile at Default na Delivery Address',
    full_name: 'Buong Pangalan',
    mobile_phone: 'Numero ng Mobile',
    default_address: 'Default na Delivery Address',
    default_address_ph: 'Kalye, Gusali, Palapag, Apt',
    city: 'Lungsod',
    postal_code: 'Postal Code',
    delivery_notes: 'Mga Tala sa Delivery',
    delivery_notes_ph: 'Entrance code, pindutin ang doorbell, iwan sa pinto...',
    change_password: 'Palitan ang Password (Opsyonal - iwang blangko kung hindi papalitan)',
    new_password_ph: 'Bagong password (min 8 karakter)',
    marketing_opt_in: 'Tumanggap ng mga promo email at bagong dating na produkto',
    save_profile: 'I-save ang Profile',
    saved_addresses: 'Mga Naka-save na Delivery Address',
    delete_btn: 'Tanggalin',
    add_new_address: 'Magdagdag ng Bagong Delivery Address',
    addr_label: 'Label (Bahay/Opisina)',
    addr_label_default: 'Bahay',
    delivery_zone: 'Delivery Zone',
    city_req: 'Lungsod *',
    street_req: 'Kalye at Numero *',
    floor_apt: 'Palapag / Apt / Entrance Code',
    floor_apt_ph: 'Floor 2, Apt 5, Code 1122#',
    phone_req: 'Telepono *',
    save_new_address: 'I-save ang Bagong Address',
    order_history: 'Kasaysayan ng Order at Live Tracking',
    no_orders: 'Wala ka pang nagagawang order.',
    total: 'Kabuuan',
    payment: 'Bayad',
    reorder_items: '↻ Umorder Muli',
    view_order_details: 'I-click upang makita ang detalye ng order →',
    status_pending: 'Nakabinbin',
    status_paid: 'Bayad na',
    status_preparing: 'Inihahanda',
    status_out_for_delivery: 'Idinideliver na',
    status_delivered: 'Naihatid na',
    status_cancelled: 'Kinansela',
    status_confirmed: 'Kumpirmado',
    status_unpaid: 'Hindi pa bayad',
    status_refunded: 'Na-refund',
    status_captured: 'Bayad na',
    status_test_paid: 'Test na Bayad'
  },
  th: {
    page_title: 'บัญชี Dinu Market ของฉัน:',
    email: 'อีเมล',
    role: 'บทบาท',
    continue_shopping: '← เลือกซื้อสินค้าต่อ',
    sign_out: 'ออกจากระบบ',
    profile_heading: 'โปรไฟล์และที่อยู่จัดส่งเริ่มต้น',
    full_name: 'ชื่อ-นามสกุล',
    mobile_phone: 'เบอร์โทรศัพท์มือถือ',
    default_address: 'ที่อยู่จัดส่งเริ่มต้น',
    default_address_ph: 'ถนน อาคาร ชั้น ห้อง',
    city: 'เมือง',
    postal_code: 'รหัสไปรษณีย์',
    delivery_notes: 'หมายเหตุการจัดส่ง',
    delivery_notes_ph: 'รหัสประตู กดกริ่ง วางไว้หน้าประตู...',
    change_password: 'เปลี่ยนรหัสผ่าน (ไม่บังคับ - เว้นว่างไว้หากไม่ต้องการเปลี่ยน)',
    new_password_ph: 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)',
    marketing_opt_in: 'รับอีเมลโปรโมชั่นและสินค้ามาใหม่',
    save_profile: 'บันทึกการเปลี่ยนแปลงโปรไฟล์',
    saved_addresses: 'ที่อยู่จัดส่งที่บันทึกไว้',
    delete_btn: 'ลบ',
    add_new_address: 'เพิ่มที่อยู่จัดส่งใหม่',
    addr_label: 'ชื่อเรียก (บ้าน/ที่ทำงาน)',
    addr_label_default: 'บ้าน',
    delivery_zone: 'โซนจัดส่ง',
    city_req: 'เมือง *',
    street_req: 'ถนนและบ้านเลขที่ *',
    floor_apt: 'ชั้น / ห้อง / รหัสประตู',
    floor_apt_ph: 'ชั้น 2 ห้อง 5 รหัส 1122#',
    phone_req: 'โทรศัพท์ *',
    save_new_address: 'บันทึกที่อยู่ใหม่',
    order_history: 'ประวัติคำสั่งซื้อและการติดตามพัสดุ',
    no_orders: 'คุณยังไม่มีคำสั่งซื้อ',
    total: 'ยอดรวม',
    payment: 'การชำระเงิน',
    reorder_items: '↻ สั่งซื้ออีกครั้ง',
    view_order_details: 'คลิกเพื่อดูรายละเอียดคำสั่งซื้อทั้งหมด →',
    status_pending: 'รอดำเนินการ',
    status_paid: 'ชำระเงินแล้ว',
    status_preparing: 'กำลังเตรียมสินค้า',
    status_out_for_delivery: 'กำลังจัดส่ง',
    status_delivered: 'จัดส่งแล้ว',
    status_cancelled: 'ยกเลิกแล้ว',
    status_confirmed: 'ยืนยันแล้ว',
    status_unpaid: 'ยังไม่ชำระ',
    status_refunded: 'คืนเงินแล้ว',
    status_captured: 'ชำระเงินแล้ว',
    status_test_paid: 'ชำระเงินทดสอบ'
  },
  hi: {
    page_title: 'मेरा Dinu Market खाता:',
    email: 'ईमेल',
    role: 'भूमिका',
    continue_shopping: '← खरीदारी जारी रखें',
    sign_out: 'साइन आउट',
    profile_heading: 'प्रोफ़ाइल और डिफ़ॉल्ट डिलीवरी पता',
    full_name: 'पूरा नाम',
    mobile_phone: 'मोबाइल फ़ोन',
    default_address: 'डिफ़ॉल्ट डिलीवरी पता',
    default_address_ph: 'गली, बिल्डिंग, मंज़िल, अपार्टमेंट',
    city: 'शहर',
    postal_code: 'पिन / पोस्टल कोड',
    delivery_notes: 'डिलीवरी निर्देश',
    delivery_notes_ph: 'एंट्रेंस कोड, घंटी बजाएं, दरवाजे पर रखें...',
    change_password: 'पासवर्ड बदलें (वैकल्पिक - वर्तमान रखने के लिए खाली छोड़ें)',
    new_password_ph: 'नया पासवर्ड (न्यूनतम 8 अक्षर)',
    marketing_opt_in: 'प्रमोशनल ईमेल और नए उत्पादों की जानकारी प्राप्त करें',
    save_profile: 'प्रोफ़ाइल परिवर्तन सहेजें',
    saved_addresses: 'सहेजे गए डिलीवरी पते',
    delete_btn: 'हटाएं',
    add_new_address: 'नया डिलीवरी पता जोड़ें',
    addr_label: 'लेबल (घर/ऑफ़िस)',
    addr_label_default: 'घर',
    delivery_zone: 'डिलीवरी क्षेत्र',
    city_req: 'शहर *',
    street_req: 'सड़क और मकान नंबर *',
    floor_apt: 'मंज़िल / अपार्टमेंट / एंट्रेंस कोड',
    floor_apt_ph: 'मंज़िल 2, अपार्टमेंट 5, कोड 1122#',
    phone_req: 'फ़ोन *',
    save_new_address: 'नया पता सहेजें',
    order_history: 'ऑर्डर इतिहास और लाइव ट्रैकिंग',
    no_orders: 'आपने अभी तक कोई ऑर्डर नहीं दिया है।',
    total: 'कुल',
    payment: 'भुगतान',
    reorder_items: '↻ फिर से ऑर्डर करें',
    view_order_details: 'पूर्ण ऑर्डर विवरण देखने के लिए क्लिक करें →',
    status_pending: 'लंबित',
    status_paid: 'भुगतान किया गया',
    status_preparing: 'तैयार किया जा रहा है',
    status_out_for_delivery: 'डिलीवरी के लिए निकला',
    status_delivered: 'डिलीवर हो गया',
    status_cancelled: 'रद्द किया गया',
    status_confirmed: 'पुष्टि की गई',
    status_unpaid: 'अवैतनिक',
    status_refunded: 'धनवापसी की गई',
    status_captured: 'भुगतान किया गया',
    status_test_paid: 'टेस्ट भुगतान'
  },
  si: {
    page_title: 'මගේ Dinu Market ගිණුම:',
    email: 'විද්‍යුත් තැපෑල',
    role: 'භූමිකාව',
    continue_shopping: '← සාප්පු සවාරිය දිගටම කරගෙන යන්න',
    sign_out: 'ඉවත් වන්න',
    profile_heading: 'පැතිකඩ සහ ප්‍රධාන බෙදාහැරීමේ ලිපිනය',
    full_name: 'සම්පූර්ණ නම',
    mobile_phone: 'ජංගම දුරකථන අංකය',
    default_address: 'ප්‍රධාන බෙදාහැරීමේ ලිපිනය',
    default_address_ph: 'වීදිය, ගොඩනැගිල්ල, මහල, නිවස',
    city: 'නගරය',
    postal_code: 'තැපැල් කේතය',
    delivery_notes: 'බෙදාහැරීමේ සටහන්',
    delivery_notes_ph: 'ප්‍රවේශ කේතය, සීනුව නාද කරන්න, දොර ළඟ තබන්න...',
    change_password: 'මුරපදය වෙනස් කරන්න (විකල්ප - පවතින මුරපදය තබා ගැනීමට හිස්ව තබන්න)',
    new_password_ph: 'නව මුරපදය (අවම අක්ෂර 8)',
    marketing_opt_in: 'වට්ටම් ඊමේල් සහ නව භාණ්ඩ තොරතුරු ලබා ගන්න',
    save_profile: 'පැතිකඩ වෙනස්කම් සුරකින්න',
    saved_addresses: 'සුරකින ලද බෙදාහැරීමේ ලිපින',
    delete_btn: 'මකන්න',
    add_new_address: 'නව බෙදාහැරීමේ ලිපිනයක් එක් කරන්න',
    addr_label: 'ලේබලය (නිවස/කාර්යාලය)',
    addr_label_default: 'නිවස',
    delivery_zone: 'බෙදාහැරීමේ කලාපය',
    city_req: 'නගරය *',
    street_req: 'වීදිය සහ අංකය *',
    floor_apt: 'මහල / නිවස / ප්‍රවේශ කේතය',
    floor_apt_ph: 'මහල 2, නිවස 5, කේතය 1122#',
    phone_req: 'දුරකථනය *',
    save_new_address: 'නව ලිපිනය සුරකින්න',
    order_history: 'ඇණවුම් ඉතිහාසය සහ සජීවී ලුහුබැඳීම',
    no_orders: 'ඔබ තවමත් ඇණවුම් කර නොමැත.',
    total: 'මුළු එකතුව',
    payment: 'ගෙවීම',
    reorder_items: '↻ නැවත ඇණවුම් කරන්න',
    view_order_details: 'සම්පූර්ණ ඇණවුම් විස්තර බැලීමට ක්ලික් කරන්න →',
    status_pending: 'පොරොත්තුවෙන්',
    status_paid: 'ගෙවා ඇත',
    status_preparing: 'සූදානම් කරමින්',
    status_out_for_delivery: 'බෙදාහැරීම සඳහා පිටත්ව ඇත',
    status_delivered: 'බෙදාහැර ඇත',
    status_cancelled: 'අවලංගු කර ඇත',
    status_confirmed: 'තහවුරු කර ඇත',
    status_unpaid: 'ගෙවා නැත',
    status_refunded: 'ආපසු ගෙවා ඇත',
    status_captured: 'ගෙවා ඇත',
    status_test_paid: 'පරීක්ෂණ ගෙවීම'
  }
};

function ta(key) {
  const lang = normalizeLanguageCode(state.lang);
  const dict = ACCOUNT_I18N[lang] || ACCOUNT_I18N.en;
  return dict[key] || ACCOUNT_I18N.en[key] || key;
}

const CHECKOUT_I18N = {
  en: {
    page_title: 'DINU MARKET Checkout',
    back_to_storefront: '← Back to Storefront',
    step1_chip: '1. Guest or Account',
    step2_chip: '2. Israeli Address',
    step3_chip: '3. Delivery Method',
    step4_chip: '4. Cost Calculation',
    step5_chip: '5. Order Summary',
    step6_chip: '6. Payment Method',
    step7_chip: '7. Payment Processing',
    step8_chip: '8. Order Confirmation',
    step9_chip: '9. Email & Tax Invoice',
    step1_heading: 'Step 1: Checkout Mode (Guest Checkout or Customer Account)',
    signed_in_as: 'Signed in as',
    signed_in_note: 'Your order will be saved to your account history with saved addresses.',
    switch_guest: 'Switch / Guest Mode',
    guest_enabled: 'Guest Checkout Enabled',
    guest_note: 'You can complete your purchase below as a Guest, or sign in to use saved addresses and order history.',
    sign_in: 'Sign In',
    register: 'Register',
    demo_customer: 'Demo Customer',
    step2_heading: 'Step 2: Contact Details & Delivery Address',
    scope_label: 'Delivery Geographic Scope:',
    scope_text: 'DINU MARKET delivers exclusively within Israel. International shipping addresses outside Israel are not accepted.',
    saved_addr_label: 'Saved Account Addresses (Click to auto-fill):',
    first_name: 'First Name *',
    last_name: 'Last Name *',
    email_label: 'Email Address (for Tax Invoice & Tracking) *',
    phone_label: 'Israeli Mobile Phone (05X-XXXXXXX) *',
    zone_label: 'Israeli Delivery Zone *',
    street_label: 'Street Address *',
    building_label: 'Building Number *',
    apt_label: 'Apartment / Floor',
    city_label: 'City / Town in Israel *',
    postcode_label: 'Israeli Postcode (7 digits) *',
    notes_label: 'Delivery Instructions (Courier / Entrance Code)',
    step34_heading: 'Step 3 & Step 4: Domestic Delivery Method & Shipping Calculation',
    selected_zone: 'Selected Zone:',
    est_timeframe: 'Estimated Delivery Timeframe:',
    standard_title: 'Standard Delivery within Israel (HFD / Cheetah Courier)',
    standard_sub: 'Door-to-door delivery',
    express_title: 'Express Delivery within Israel (Same / Next Business Day)',
    express_sub: 'Priority dispatch with thermal protection',
    locker_title: 'Local Pickup / 24/7 Collection Point',
    locker_sub: 'Collect at your convenience via SMS code',
    free_label: 'FREE (₪0.00)',
    step67_heading: 'Step 6 & Step 7: Secure Payment Gateway (₪ ILS)',
    test_banner_title: 'TEST MODE ACTIVE (Sandbox Payment):',
    test_banner_body: 'Default test payment details are automatically populated below. No real financial transaction will occur, production stock will not be reduced, and order notification emails will be routed to',
    pci_note: 'PCI-DSS Level 1 Tokenized Payment Gateway (Tranzila / Cardcom / Meshulam / PayPlus / Stripe / PayPal). Raw card numbers and CVV codes are never stored on DINU MARKET servers.',
    pm_card: 'Credit / Debit Card (Visa/MC/Amex/Isracard)',
    pm_bit: 'Bit (Israel)',
    cardholder_label: 'Cardholder Name',
    cardholder_ph: 'Full Name on Card',
    card_last4_label: 'Tokenized Card Preview (Last 4 Digits)',
    card_expiry_label: 'Expiry Date (MM/YY)',
    card_cvv_label: 'Security Code (CVV — never stored)',
    installments_label: 'Installments (Interest-Free)',
    inst_1: '1 Regular Payment',
    inst_2: '2 Interest-Free Payments',
    inst_3: '3 Interest-Free Payments',
    ready_alt_pay: 'Ready to authorize instant tokenized payment in ₪ ILS via',
    processing_order: 'Processing Order...',
    confirm_test_pay: 'Confirm Test Payment',
    authorize_pay: 'Authorize Payment',
    place_order_suffix: '& Place Order',
    step5_heading: 'Step 5: Final Order Summary',
    qty_label: 'Qty:',
    subtotal_label: 'Basket Subtotal:',
    promo_discount: 'Promo Discount',
    delivery_label: 'Delivery',
    vat_label: 'Included 18% Israeli VAT:',
    total_payable: 'Total Payable:',
    conf_badge: 'ORDER CONFIRMED • STATUS:',
    conf_thank_you: 'Thank You! Order',
    conf_is_confirmed: 'is Confirmed',
    conf_tax_invoice: 'Official Israeli Tax Invoice:',
    conf_tx_ref: 'Transaction Ref:',
    print_receipt: 'Print Tax Invoice / Receipt',
    conf_delivery_heading: 'Domestic Israeli Delivery & Live Tracking',
    conf_recipient: 'Recipient:',
    conf_address: 'Address:',
    conf_carrier: 'Carrier:',
    conf_tracking: 'Tracking Number:',
    conf_email_heading: 'Confirmation Email & Payment Receipt',
    conf_sent_to: 'Sent To:',
    conf_subject: 'Subject:',
    conf_pay_status: 'Payment Status:',
    conf_pay_method: 'Payment Method:',
    conf_total_paid: 'Total Paid (incl. 18% VAT):',
    conf_itemized_heading: 'Itemized Order Summary',
    col_product: 'Product',
    col_variant: 'Pack Variant',
    col_qty: 'Qty',
    col_unit_price: 'Unit Price',
    col_line_total: 'Line Total',
    view_order_history: 'View Order History & Tracking',
    continue_shopping: 'Continue Shopping at DINU MARKET →'
  },
  he: {
    page_title: 'קופה ותשלום — DINU MARKET',
    back_to_storefront: 'חזרה לחנות →',
    step1_chip: '1. אורח או חשבון',
    step2_chip: '2. כתובת בישראל',
    step3_chip: '3. שיטת משלוח',
    step4_chip: '4. חישוב עלויות',
    step5_chip: '5. סיכום הזמנה',
    step6_chip: '6. אמצעי תשלום',
    step7_chip: '7. עיבוד תשלום',
    step8_chip: '8. אישור הזמנה',
    step9_chip: '9. מייל וחשבונית מס',
    step1_heading: 'שלב 1: מצב קופה (רכישה כאורח או התחברות לחשבון)',
    signed_in_as: 'מחובר/ת בתור',
    signed_in_note: 'ההזמנה תישמר בהיסטוריית ההזמנות שלך עם הכתובות השמורות.',
    switch_guest: 'החלפת משתמש / אורח',
    guest_enabled: 'רכישה כאורח זמינה',
    guest_note: 'ניתן להשלים את ההזמנה כאורח למטה, או להתחבר כדי להשתמש בכתובות שמורות ובהיסטוריית הזמנות.',
    sign_in: 'התחברות',
    register: 'הרשמה',
    demo_customer: 'לקוח לדוגמה',
    step2_heading: 'שלב 2: פרטי קשר וכתובת למשלוח',
    scope_label: 'אזור משלוחים:',
    scope_text: 'DINU MARKET מספקת משלוחים בישראל בלבד. לא ניתן להזין כתובות מחוץ לישראל.',
    saved_addr_label: 'כתובות שמורות בחשבון (לחצו למילוי אוטומטי):',
    first_name: 'שם פרטי *',
    last_name: 'שם משפחה *',
    email_label: 'כתובת אימייל (לחשבונית מס ומעקב) *',
    phone_label: 'טלפון נייד ישראלי (05X-XXXXXXX) *',
    zone_label: 'אזור משלוח בישראל *',
    street_label: 'רחוב *',
    building_label: 'מספר בית *',
    apt_label: 'דירה / קומה',
    city_label: 'עיר / יישוב בישראל *',
    postcode_label: 'מיקוד ישראלי (7 ספרות) *',
    notes_label: 'הוראות לשליח / קוד כניסה',
    step34_heading: 'שלב 3 ושלב 4: בחירת שיטת משלוח וחישוב עלות',
    selected_zone: 'אזור נבחר:',
    est_timeframe: 'זמן אספקה משוער:',
    standard_title: 'משלוח רגיל בישראל (שליח עד הבית HFD / צ׳יטה)',
    standard_sub: 'משלוח מדלת לדלת',
    express_title: 'משלוח אקספרס בישראל (היום / יום עסקים הבא)',
    express_sub: 'משלוח בעדיפות עם הגנה תרמית',
    locker_title: 'איסוף עצמי / נקודת איסוף 24/7',
    locker_sub: 'איסוף נוח באמצעות קוד SMS',
    free_label: 'חינם (₪0.00)',
    step67_heading: 'שלב 6 ושלב 7: שער תשלום מאובטח (₪ ILS)',
    test_banner_title: 'מצב בדיקה פעיל (תשלום Sandbox):',
    test_banner_body: 'פרטי התשלום לבדיקה מולאו אוטומטית למטה. לא יתבצע חיוב אמיתי, מלאי הייצור לא יופחת, והודעת ההזמנה תישלח אל',
    pci_note: 'שער תשלום מאובטח בתקן PCI-DSS Level 1. מספרי כרטיס מלאים וקוד CVV אינם נשמרים בשרתי DINU MARKET.',
    pm_card: 'כרטיס אשראי / חיוב (Visa/MC/Amex/Isracard)',
    pm_bit: 'ביט (Bit ישראל)',
    cardholder_label: 'שם בעל הכרטיס',
    cardholder_ph: 'שם מלא על הכרטיס',
    card_last4_label: '4 ספרות אחרונות של הכרטיס',
    card_expiry_label: 'תוקף (MM/YY)',
    card_cvv_label: 'קוד אבטחה (CVV — לא נשמר)',
    installments_label: 'תשלומים ללא ריבית',
    inst_1: 'תשלום 1 רגיל',
    inst_2: '2 תשלומים ללא ריבית',
    inst_3: '3 תשלומים ללא ריבית',
    ready_alt_pay: 'מוכן לאישור תשלום מיידי ב-₪ באמצעות',
    processing_order: 'מעבד הזמנה...',
    confirm_test_pay: 'אישור תשלום בדיקה',
    authorize_pay: 'אישור תשלום',
    place_order_suffix: 'והשלמת הזמנה',
    step5_heading: 'שלב 5: סיכום הזמנה סופי',
    qty_label: 'כמות:',
    subtotal_label: 'סכום ביניים:',
    promo_discount: 'הנחת קופון',
    delivery_label: 'משלוח',
    vat_label: 'כולל מע״מ 18%:',
    total_payable: 'סה״כ לתשלום:',
    conf_badge: 'ההזמנה אושרה • סטטוס:',
    conf_thank_you: 'תודה! הזמנה',
    conf_is_confirmed: 'אושרה בהצלחה',
    conf_tax_invoice: 'חשבונית מס קבלה:',
    conf_tx_ref: 'אסמכתא:',
    print_receipt: 'הדפסת חשבונית / קבלה',
    conf_delivery_heading: 'משלוח בישראל ומעקב חי',
    conf_recipient: 'נמען:',
    conf_address: 'כתובת:',
    conf_carrier: 'חברת משלוחים:',
    conf_tracking: 'מספר מעקב:',
    conf_email_heading: 'מייל אישור וקבלת תשלום',
    conf_sent_to: 'נשלח אל:',
    conf_subject: 'נושא:',
    conf_pay_status: 'סטטוס תשלום:',
    conf_pay_method: 'אמצעי תשלום:',
    conf_total_paid: 'סה״כ שולם (כולל 18% מע״מ):',
    conf_itemized_heading: 'פירוט פריטי ההזמנה',
    col_product: 'מוצר',
    col_variant: 'אריזה',
    col_qty: 'כמות',
    col_unit_price: 'מחיר יחידה',
    col_line_total: 'סה״כ שורה',
    view_order_history: 'צפייה בהיסטוריית הזמנות ומעקב',
    continue_shopping: 'המשך בקניות ב-DINU MARKET ←'
  },
  tl: {
    page_title: 'DINU MARKET Checkout',
    back_to_storefront: '← Bumalik sa Tindahan',
    step1_chip: '1. Bisita o Account',
    step2_chip: '2. Address sa Israel',
    step3_chip: '3. Paraan ng Delivery',
    step4_chip: '4. Kalkulasyon ng Gastos',
    step5_chip: '5. Buod ng Order',
    step6_chip: '6. Paraan ng Bayad',
    step7_chip: '7. Pagproseso ng Bayad',
    step8_chip: '8. Kumpirmasyon ng Order',
    step9_chip: '9. Email at Resibo',
    step1_heading: 'Hakbang 1: Checkout Mode (Guest Checkout o Customer Account)',
    signed_in_as: 'Naka-sign in bilang',
    signed_in_note: 'Ang iyong order ay ise-save sa iyong kasaysayan ng order.',
    switch_guest: 'Lumipat / Guest Mode',
    guest_enabled: 'Bukas ang Guest Checkout',
    guest_note: 'Maaari kang mag-checkout bilang Bisita sa ibaba, o mag-sign in para sa mga naka-save na address.',
    sign_in: 'Mag-sign In',
    register: 'Magrehistro',
    demo_customer: 'Demo Customer',
    step2_heading: 'Hakbang 2: Detalye ng Pakikipag-ugnayan at Delivery Address',
    scope_label: 'Saklaw ng Delivery:',
    scope_text: 'Nagde-deliver lamang ang DINU MARKET sa loob ng Israel.',
    saved_addr_label: 'Mga Naka-save na Address (I-click upang punan):',
    first_name: 'Pangalan *',
    last_name: 'Apelyido *',
    email_label: 'Email Address (para sa Resibo at Tracking) *',
    phone_label: 'Numero ng Mobile sa Israel (05X-XXXXXXX) *',
    zone_label: 'Delivery Zone sa Israel *',
    street_label: 'Kalye *',
    building_label: 'Numero ng Gusali *',
    apt_label: 'Apartment / Palapag',
    city_label: 'Lungsod sa Israel *',
    postcode_label: 'Postal Code sa Israel (7 digit) *',
    notes_label: 'Mga Tagubilin sa Delivery / Entrance Code',
    step34_heading: 'Hakbang 3 at 4: Paraan ng Delivery at Bayad sa Pagpapadala',
    selected_zone: 'Napiling Zone:',
    est_timeframe: 'Tinatayang Oras ng Delivery:',
    standard_title: 'Standard Delivery sa Israel (HFD / Cheetah Courier)',
    standard_sub: 'Door-to-door na delivery',
    express_title: 'Express Delivery sa Israel (Pareho / Susunod na Araw)',
    express_sub: 'Priority dispatch na may thermal protection',
    locker_title: 'Local Pickup / 24/7 Collection Point',
    locker_sub: 'Kunin sa iyong kaginhawahan gamit ang SMS code',
    free_label: 'LIBRE (₪0.00)',
    step67_heading: 'Hakbang 6 at 7: Ligtas na Pagbabayad (₪ ILS)',
    test_banner_title: 'TEST MODE ACTIVE (Sandbox Payment):',
    test_banner_body: 'Awtomatikong nakalagay ang test payment details sa ibaba. Walang totoong singil at ang order email ay ipapadala sa',
    pci_note: 'PCI-DSS Level 1 Tokenized Payment Gateway. Hindi kailanman sine-save ang buong numero ng card at CVV.',
    pm_card: 'Credit / Debit Card (Visa/MC/Amex/Isracard)',
    pm_bit: 'Bit (Israel)',
    cardholder_label: 'Pangalan sa Card',
    cardholder_ph: 'Buong Pangalan sa Card',
    card_last4_label: 'Huling 4 na Digit ng Card',
    card_expiry_label: 'Petsa ng Pag-expire (MM/YY)',
    card_cvv_label: 'Security Code (CVV — hindi sine-save)',
    installments_label: 'Installments (Walang Interes)',
    inst_1: '1 Regular na Bayad',
    inst_2: '2 Bayad na Walang Interes',
    inst_3: '3 Bayad na Walang Interes',
    ready_alt_pay: 'Handang magbayad sa ₪ ILS gamit ang',
    processing_order: 'Pinoproseso ang Order...',
    confirm_test_pay: 'Kumpirmahin ang Test Payment',
    authorize_pay: 'Magbayad',
    place_order_suffix: 'at Isumite ang Order',
    step5_heading: 'Hakbang 5: Buod ng Order',
    qty_label: 'Dami:',
    subtotal_label: 'Subtotal ng Basket:',
    promo_discount: 'Diskwento',
    delivery_label: 'Delivery',
    vat_label: 'Kasamang 18% VAT:',
    total_payable: 'Kabuuang Babayaran:',
    conf_badge: 'KUMPIRMADO ANG ORDER • STATUS:',
    conf_thank_you: 'Salamat! Ang Order',
    conf_is_confirmed: 'ay Kumpirmado',
    conf_tax_invoice: 'Opisyal na Tax Invoice:',
    conf_tx_ref: 'Transaction Ref:',
    print_receipt: 'I-print ang Resibo',
    conf_delivery_heading: 'Delivery sa Israel at Live Tracking',
    conf_recipient: 'Tatanggap:',
    conf_address: 'Address:',
    conf_carrier: 'Courier:',
    conf_tracking: 'Tracking Number:',
    conf_email_heading: 'Email ng Kumpirmasyon at Resibo',
    conf_sent_to: 'Ipinadala sa:',
    conf_subject: 'Paksa:',
    conf_pay_status: 'Status ng Bayad:',
    conf_pay_method: 'Paraan ng Bayad:',
    conf_total_paid: 'Kabuuang Binayaran (kasama ang 18% VAT):',
    conf_itemized_heading: 'Detalye ng mga Biniling Produkto',
    col_product: 'Produkto',
    col_variant: 'Variant',
    col_qty: 'Dami',
    col_unit_price: 'Presyo',
    col_line_total: 'Kabuuan',
    view_order_history: 'Tingnan ang Kasaysayan ng Order',
    continue_shopping: 'Magpatuloy sa Pamimili sa DINU MARKET →'
  },
  th: {
    page_title: 'ชำระเงิน — DINU MARKET',
    back_to_storefront: '← กลับไปหน้าร้าน',
    step1_chip: '1. ผู้เยี่ยมชมหรือบัญชี',
    step2_chip: '2. ที่อยู่ในอิสราเอล',
    step3_chip: '3. วิธีจัดส่ง',
    step4_chip: '4. คำนวณค่าจัดส่ง',
    step5_chip: '5. สรุปคำสั่งซื้อ',
    step6_chip: '6. วิธีชำระเงิน',
    step7_chip: '7. ดำเนินการชำระเงิน',
    step8_chip: '8. ยืนยันคำสั่งซื้อ',
    step9_chip: '9. อีเมลและใบกำกับภาษี',
    step1_heading: 'ขั้นตอนที่ 1: โหมดการชำระเงิน (ผู้เยี่ยมชมหรือบัญชีลูกค้า)',
    signed_in_as: 'เข้าสู่ระบบในชื่อ',
    signed_in_note: 'คำสั่งซื้อของคุณจะถูกบันทึกในประวัติคำสั่งซื้อของคุณ',
    switch_guest: 'สลับบัญชี / โหมดผู้เยี่ยมชม',
    guest_enabled: 'รองรับการสั่งซื้อแบบผู้เยี่ยมชม',
    guest_note: 'คุณสามารถสั่งซื้อแบบผู้เยี่ยมชมด้านล่าง หรือเข้าสู่ระบบเพื่อใช้ที่อยู่ที่บันทึกไว้',
    sign_in: 'เข้าสู่ระบบ',
    register: 'สมัครสมาชิก',
    demo_customer: 'ลูกค้าทดลอง',
    step2_heading: 'ขั้นตอนที่ 2: ข้อมูลติดต่อและที่อยู่จัดส่ง',
    scope_label: 'พื้นที่จัดส่ง:',
    scope_text: 'DINU MARKET จัดส่งเฉพาะภายในประเทศอิสราเอลเท่านั้น',
    saved_addr_label: 'ที่อยู่ที่บันทึกไว้ (คลิกเพื่อกรอกอัตโนมัติ):',
    first_name: 'ชื่อจริง *',
    last_name: 'นามสกุล *',
    email_label: 'อีเมล (สำหรับใบกำกับภาษีและการติดตาม) *',
    phone_label: 'เบอร์มือถือในอิสราเอล (05X-XXXXXXX) *',
    zone_label: 'โซนจัดส่งในอิสราเอล *',
    street_label: 'ถนน *',
    building_label: 'เลขที่อาคาร *',
    apt_label: 'ห้อง / ชั้น',
    city_label: 'เมืองในอิสราเอล *',
    postcode_label: 'รหัสไปรษณีย์อิสราเอล (7 หลัก) *',
    notes_label: 'คำแนะนำการจัดส่ง / รหัสประตู',
    step34_heading: 'ขั้นตอนที่ 3 และ 4: วิธีจัดส่งและค่าจัดส่ง',
    selected_zone: 'โซนที่เลือก:',
    est_timeframe: 'ระยะเวลาจัดส่งโดยประมาณ:',
    standard_title: 'จัดส่งมาตรฐานในอิสราเอล (HFD / Cheetah Courier)',
    standard_sub: 'จัดส่งถึงหน้าบ้าน',
    express_title: 'จัดส่งด่วนในอิสราเอล (วันเดียวกัน / วันทำการถัดไป)',
    express_sub: 'จัดส่งด่วนพร้อมการปกป้องความร้อน',
    locker_title: 'รับสินค้าเอง / จุดรับพัสดุ 24/7',
    locker_sub: 'รับสินค้าได้สะดวกด้วยรหัส SMS',
    free_label: 'ฟรี (₪0.00)',
    step67_heading: 'ขั้นตอนที่ 6 และ 7: ช่องทางชำระเงินปลอดภัย (₪ ILS)',
    test_banner_title: 'โหมดทดสอบทำงานอยู่ (Sandbox Payment):',
    test_banner_body: 'ระบบกรอกข้อมูลการชำระเงินทดสอบให้อัตโนมัติ ไม่มีการตัดเงินจริง และอีเมลแจ้งเตือนจะส่งไปที่',
    pci_note: 'ระบบชำระเงินมาตรฐาน PCI-DSS Level 1 ไม่มีการจัดเก็บหมายเลขบัตรและรหัส CVV บนเซิร์ฟเวอร์',
    pm_card: 'บัตรเครดิต / เดบิต (Visa/MC/Amex/Isracard)',
    pm_bit: 'Bit (อิสราเอล)',
    cardholder_label: 'ชื่อผู้ถือบัตร',
    cardholder_ph: 'ชื่อเต็มบนบัตร',
    card_last4_label: 'เลข 4 หลักสุดท้ายของบัตร',
    card_expiry_label: 'วันหมดอายุ (MM/YY)',
    card_cvv_label: 'รหัสความปลอดภัย (CVV — ไม่บันทึก)',
    installments_label: 'ผ่อนชำระ (ปลอดดอกเบี้ย)',
    inst_1: 'ชำระครั้งเดียว',
    inst_2: 'ผ่อนชำระ 2 งวด 0%',
    inst_3: 'ผ่อนชำระ 3 งวด 0%',
    ready_alt_pay: 'พร้อมชำระเงินในสกุล ₪ ILS ผ่าน',
    processing_order: 'กำลังดำเนินการสั่งซื้อ...',
    confirm_test_pay: 'ยืนยันการชำระเงินทดสอบ',
    authorize_pay: 'ยืนยันการชำระเงิน',
    place_order_suffix: 'และสั่งซื้อสินค้า',
    step5_heading: 'ขั้นตอนที่ 5: สรุปคำสั่งซื้อ',
    qty_label: 'จำนวน:',
    subtotal_label: 'ยอดรวมสินค้า:',
    promo_discount: 'ส่วนลดโปรโมชั่น',
    delivery_label: 'ค่าจัดส่ง',
    vat_label: 'รวม VAT 18% แล้ว:',
    total_payable: 'ยอดชำระทั้งหมด:',
    conf_badge: 'ยืนยันคำสั่งซื้อแล้ว • สถานะ:',
    conf_thank_you: 'ขอบคุณ! คำสั่งซื้อ',
    conf_is_confirmed: 'ได้รับการยืนยันแล้ว',
    conf_tax_invoice: 'ใบกำกับภาษี:',
    conf_tx_ref: 'หมายเลขอ้างอิง:',
    print_receipt: 'พิมพ์ใบเสร็จ / ใบกำกับภาษี',
    conf_delivery_heading: 'การจัดส่งในอิสราเอลและการติดตามพัสดุ',
    conf_recipient: 'ผู้รับ:',
    conf_address: 'ที่อยู่:',
    conf_carrier: 'ผู้ให้บริการจัดส่ง:',
    conf_tracking: 'หมายเลขติดตามพัสดุ:',
    conf_email_heading: 'อีเมลยืนยันและใบเสร็จชำระเงิน',
    conf_sent_to: 'ส่งไปที่:',
    conf_subject: 'หัวข้อ:',
    conf_pay_status: 'สถานะการชำระเงิน:',
    conf_pay_method: 'วิธีชำระเงิน:',
    conf_total_paid: 'ยอดที่ชำระแล้ว (รวม VAT 18%):',
    conf_itemized_heading: 'รายการสินค้าที่สั่งซื้อ',
    col_product: 'สินค้า',
    col_variant: 'ขนาด/แพ็ค',
    col_qty: 'จำนวน',
    col_unit_price: 'ราคาต่อหน่วย',
    col_line_total: 'รวม',
    view_order_history: 'ดูประวัติคำสั่งซื้อและติดตามพัสดุ',
    continue_shopping: 'เลือกซื้อสินค้าต่อที่ DINU MARKET →'
  },
  hi: {
    page_title: 'DINU MARKET चेकआउट',
    back_to_storefront: '← स्टोर पर वापस जाएं',
    step1_chip: '1. गेस्ट या खाता',
    step2_chip: '2. इज़राइल पता',
    step3_chip: '3. डिलीवरी तरीका',
    step4_chip: '4. शुल्क गणना',
    step5_chip: '5. ऑर्डर सारांश',
    step6_chip: '6. भुगतान तरीका',
    step7_chip: '7. भुगतान प्रक्रिया',
    step8_chip: '8. ऑर्डर पुष्टि',
    step9_chip: '9. ईमेल और रसीद',
    step1_heading: 'चरण 1: चेकआउट मोड (गेस्ट चेकआउट या ग्राहक खाता)',
    signed_in_as: 'साइन इन हैं:',
    signed_in_note: 'आपका ऑर्डर आपके खाता इतिहास में सहेजा जाएगा।',
    switch_guest: 'खाता बदलें / गेस्ट मोड',
    guest_enabled: 'गेस्ट चेकआउट उपलब्ध है',
    guest_note: 'आप नीचे गेस्ट के रूप में ऑर्डर पूरा कर सकते हैं, या सहेजे गए पतों के लिए साइन इन कर सकते हैं।',
    sign_in: 'साइन इन',
    register: 'रजिस्टर करें',
    demo_customer: 'डेमो ग्राहक',
    step2_heading: 'चरण 2: संपर्क विवरण और डिलीवरी पता',
    scope_label: 'डिलीवरी क्षेत्र:',
    scope_text: 'DINU MARKET केवल इज़राइल के भीतर डिलीवरी करता है।',
    saved_addr_label: 'सहेजे गए पते (ऑटो-फ़िल के लिए क्लिक करें):',
    first_name: 'पहला नाम *',
    last_name: 'अंतिम नाम *',
    email_label: 'ईमेल पता (टैक्स इनवॉइस और ट्रैकिंग के लिए) *',
    phone_label: 'इज़राइली मोबाइल फ़ोन (05X-XXXXXXX) *',
    zone_label: 'इज़राइली डिलीवरी क्षेत्र *',
    street_label: 'सड़क का पता *',
    building_label: 'भवन संख्या *',
    apt_label: 'अपार्टमेंट / मंज़िल',
    city_label: 'इज़राइल में शहर / कस्बा *',
    postcode_label: 'इज़राइली पोस्टकोड (7 अंक) *',
    notes_label: 'डिलीवरी निर्देश / एंट्रेंस कोड',
    step34_heading: 'चरण 3 और 4: डिलीवरी तरीका और शिपिंग गणना',
    selected_zone: 'चयनित क्षेत्र:',
    est_timeframe: 'अनुमानित डिलीवरी समय:',
    standard_title: 'इज़राइल में मानक डिलीवरी (HFD / Cheetah Courier)',
    standard_sub: 'डोर-टू-डोर डिलीवरी',
    express_title: 'एक्सप्रेस डिलीवरी (उसी दिन / अगले कार्य दिवस)',
    express_sub: 'थर्मल सुरक्षा के साथ प्राथमिकता डिस्पैच',
    locker_title: 'लोकल पिकअप / 24/7 कलेक्शन पॉइंट',
    locker_sub: 'SMS कोड से अपनी सुविधा अनुसार प्राप्त करें',
    free_label: 'मुफ़्त (₪0.00)',
    step67_heading: 'चरण 6 और 7: सुरक्षित भुगतान गेटवे (₪ ILS)',
    test_banner_title: 'टेस्ट मोड सक्रिय (Sandbox भुगतान):',
    test_banner_body: 'नीचे डिफ़ॉल्ट टेस्ट भुगतान विवरण स्वतः भरे गए हैं। कोई वास्तविक शुल्क नहीं लगेगा और ऑर्डर ईमेल भेजा जाएगा:',
    pci_note: 'PCI-DSS Level 1 सुरक्षित भुगतान। कार्ड नंबर और CVV कभी भी सर्वर पर सहेजे नहीं जाते।',
    pm_card: 'क्रेडिट / डेबिट कार्ड (Visa/MC/Amex/Isracard)',
    pm_bit: 'Bit (इज़राइल)',
    cardholder_label: 'कार्डधारक का नाम',
    cardholder_ph: 'कार्ड पर पूरा नाम',
    card_last4_label: 'कार्ड के अंतिम 4 अंक',
    card_expiry_label: 'समाप्ति तिथि (MM/YY)',
    card_cvv_label: 'सुरक्षा कोड (CVV — सहेजा नहीं जाता)',
    installments_label: 'किश्तें (ब्याज-मुक्त)',
    inst_1: '1 नियमित भुगतान',
    inst_2: '2 ब्याज-मुक्त किश्तें',
    inst_3: '3 ब्याज-मुक्त किश्तें',
    ready_alt_pay: '₪ ILS में तुरंत भुगतान करने के लिए तैयार:',
    processing_order: 'ऑर्डर संसाधित हो रहा है...',
    confirm_test_pay: 'टेस्ट भुगतान पुष्टि करें',
    authorize_pay: 'भुगतान अधिकृत करें',
    place_order_suffix: 'और ऑर्डर दें',
    step5_heading: 'चरण 5: अंतिम ऑर्डर सारांश',
    qty_label: 'मात्रा:',
    subtotal_label: 'बास्केट उप-योग:',
    promo_discount: 'प्रोमो छूट',
    delivery_label: 'डिलीवरी',
    vat_label: 'शामिल 18% इज़राइली VAT:',
    total_payable: 'कुल देय राशि:',
    conf_badge: 'ऑर्डर की पुष्टि • स्थिति:',
    conf_thank_you: 'धन्यवाद! ऑर्डर',
    conf_is_confirmed: 'की पुष्टि हो गई है',
    conf_tax_invoice: 'आधिकारिक टैक्स इनवॉइस:',
    conf_tx_ref: 'लेनदेन संदर्भ:',
    print_receipt: 'रसीद / इनवॉइस प्रिंट करें',
    conf_delivery_heading: 'इज़राइल डिलीवरी और लाइव ट्रैकिंग',
    conf_recipient: 'प्राप्तकर्ता:',
    conf_address: 'पता:',
    conf_carrier: 'कूरियर:',
    conf_tracking: 'ट्रैकिंग नंबर:',
    conf_email_heading: 'पुष्टि ईमेल और भुगतान रसीद',
    conf_sent_to: 'भेजा गया:',
    conf_subject: 'विषय:',
    conf_pay_status: 'भुगतान स्थिति:',
    conf_pay_method: 'भुगतान तरीका:',
    conf_total_paid: 'कुल भुगतान (18% VAT सहित):',
    conf_itemized_heading: 'ऑर्डर किए गए उत्पादों का विवरण',
    col_product: 'उत्पाद',
    col_variant: 'पैक',
    col_qty: 'मात्रा',
    col_unit_price: 'इकाई मूल्य',
    col_line_total: 'कुल',
    view_order_history: 'ऑर्डर इतिहास और ट्रैकिंग देखें',
    continue_shopping: 'DINU MARKET पर खरीदारी जारी रखें →'
  },
  si: {
    page_title: 'DINU MARKET ගෙවීම් පිටුව',
    back_to_storefront: '← වෙළඳසැලට ආපසු යන්න',
    step1_chip: '1. අමුත්තෙක් හෝ ගිණුම',
    step2_chip: '2. ඊශ්‍රායල ලිපිනය',
    step3_chip: '3. බෙදාහැරීමේ ක්‍රමය',
    step4_chip: '4. ගාස්තු ගණනය',
    step5_chip: '5. ඇණවුම් සාරාංශය',
    step6_chip: '6. ගෙවීමේ ක්‍රමය',
    step7_chip: '7. ගෙවීම සැකසීම',
    step8_chip: '8. ඇණවුම තහවුරු කිරීම',
    step9_chip: '9. ඊමේල් සහ රිසිට්පත',
    step1_heading: 'පියවර 1: ගෙවීම් ක්‍රමය (අමුත්තෙක් හෝ පාරිභෝගික ගිණුම)',
    signed_in_as: 'පිවිස සිටින්නේ',
    signed_in_note: 'ඔබගේ ඇණවුම ඔබගේ ගිණුම් ඉතිහාසයේ සුරැකෙනු ඇත.',
    switch_guest: 'මාරු වන්න / අමුත්තෙක් ලෙස',
    guest_enabled: 'අමුත්තෙක් ලෙස ඇණවුම් කළ හැක',
    guest_note: 'ඔබට පහතින් අමුත්තෙක් ලෙස මිලදී ගැනීම සම්පූර්ණ කළ හැක, නැතහොත් ගිණුමට පිවිසිය හැක.',
    sign_in: 'පිවිසෙන්න',
    register: 'ලියාපදිංචි වන්න',
    demo_customer: 'ආදර්ශ පාරිභෝගික',
    step2_heading: 'පියවර 2: සම්බන්ධතා විස්තර සහ බෙදාහැරීමේ ලිපිනය',
    scope_label: 'බෙදාහැරීමේ කලාපය:',
    scope_text: 'DINU MARKET ඊශ්‍රායලය තුළ පමණක් බෙදාහැරීම් සිදු කරයි.',
    saved_addr_label: 'සුරකින ලද ලිපින (ස්වයංක්‍රීයව පිරවීමට ක්ලික් කරන්න):',
    first_name: 'මුල් නම *',
    last_name: 'අවසන් නම *',
    email_label: 'විද්‍යුත් තැපෑල (රිසිට්පත සහ ලුහුබැඳීම සඳහා) *',
    phone_label: 'ඊශ්‍රායල ජංගම දුරකථන අංකය (05X-XXXXXXX) *',
    zone_label: 'ඊශ්‍රායල බෙදාහැරීමේ කලාපය *',
    street_label: 'වීදි ලිපිනය *',
    building_label: 'ගොඩනැගිලි අංකය *',
    apt_label: 'නිවස / මහල',
    city_label: 'ඊශ්‍රායලයේ නගරය *',
    postcode_label: 'තැපැල් කේතය (අංක 7) *',
    notes_label: 'බෙදාහැරීමේ උපදෙස් / ප්‍රවේශ කේතය',
    step34_heading: 'පියවර 3 සහ 4: බෙදාහැරීමේ ක්‍රමය සහ ගාස්තු',
    selected_zone: 'තෝරාගත් කලාපය:',
    est_timeframe: 'ඇස්තමේන්තුගත කාලය:',
    standard_title: 'සාමාන්‍ය බෙදාහැරීම (HFD / Cheetah Courier)',
    standard_sub: 'නිවසටම බෙදාහැරීම',
    express_title: 'ශීඝ්‍රගාමී බෙදාහැරීම (එදිනම / ඊළඟ වැඩ කරන දිනය)',
    express_sub: 'ප්‍රමුඛතා බෙදාහැරීම',
    locker_title: 'දේශීය ලබාගැනීම / 24/7 ලොකර්',
    locker_sub: 'SMS කේතය මගින් පහසුවෙන් ලබාගන්න',
    free_label: 'නොමිලේ (₪0.00)',
    step67_heading: 'පියවර 6 සහ 7: ආරක්ෂිත ගෙවීම් ද්වාරය (₪ ILS)',
    test_banner_title: 'පරීක්ෂණ මාදිලිය සක්‍රීයයි (Sandbox):',
    test_banner_body: 'පරීක්ෂණ ගෙවීම් විස්තර ස්වයංක්‍රීයව පුරවා ඇත. සැබෑ මුදල් අය නොකෙරෙන අතර ඇණවුම් ඊමේල් යවනු ලබන්නේ:',
    pci_note: 'PCI-DSS Level 1 ආරක්ෂිත ගෙවීම. කාඩ්පත් අංක සහ CVV කිසිවිටෙක සුරකිනු නොලැබේ.',
    pm_card: 'ක්‍රෙඩිට් / ඩෙබිට් කාඩ් (Visa/MC/Amex/Isracard)',
    pm_bit: 'Bit (ඊශ්‍රායලය)',
    cardholder_label: 'කාඩ්පත් හිමියාගේ නම',
    cardholder_ph: 'කාඩ්පතේ සම්පූර්ණ නම',
    card_last4_label: 'කාඩ්පතේ අවසන් ඉලක්කම් 4',
    card_expiry_label: 'කල් ඉකුත් වන දිනය (MM/YY)',
    card_cvv_label: 'ආරක්ෂක කේතය (CVV — සුරකිනු නොලැබේ)',
    installments_label: 'වාරික ගෙවීම් (පොලී රහිත)',
    inst_1: 'සාමාන්‍ය ගෙවීම 1',
    inst_2: 'පොලී රහිත වාරික 2',
    inst_3: 'පොලී රහිත වාරික 3',
    ready_alt_pay: '₪ ILS වලින් ක්ෂණික ගෙවීමට සූදානම්:',
    processing_order: 'ඇණවුම සකසමින්...',
    confirm_test_pay: 'පරීක්ෂණ ගෙවීම තහවුරු කරන්න',
    authorize_pay: 'ගෙවීම අනුමත කරන්න',
    place_order_suffix: 'සහ ඇණවුම තබන්න',
    step5_heading: 'පියවර 5: අවසන් ඇණවුම් සාරාංශය',
    qty_label: 'ප්‍රමාණය:',
    subtotal_label: 'උප එකතුව:',
    promo_discount: 'වට්ටම',
    delivery_label: 'බෙදාහැරීම',
    vat_label: '18% VAT ඇතුළත්:',
    total_payable: 'ගෙවිය යුතු මුළු මුදල:',
    conf_badge: 'ඇණවුම තහවුරුයි • තත්ත්වය:',
    conf_thank_you: 'ස්තුතියි! ඇණවුම',
    conf_is_confirmed: 'තහවුරු කරන ලදී',
    conf_tax_invoice: 'නිල බදු ඉන්වොයිසිය:',
    conf_tx_ref: 'ගනුදෙනු අංකය:',
    print_receipt: 'රිසිට්පත මුද්‍රණය කරන්න',
    conf_delivery_heading: 'ඊශ්‍රායල බෙදාහැරීම සහ සජීවී ලුහුබැඳීම',
    conf_recipient: 'ලබන්නා:',
    conf_address: 'ලිපිනය:',
    conf_carrier: 'බෙදාහරින්නා:',
    conf_tracking: 'ලුහුබැඳීමේ අංකය:',
    conf_email_heading: 'තහවුරු කිරීමේ ඊමේල් සහ රිසිට්පත',
    conf_sent_to: 'යවන ලද්දේ:',
    conf_subject: 'මාතෘකාව:',
    conf_pay_status: 'ගෙවීම් තත්ත්වය:',
    conf_pay_method: 'ගෙවීමේ ක්‍රමය:',
    conf_total_paid: 'මුළු ගෙවූ මුදල (18% VAT ඇතුළත්):',
    conf_itemized_heading: 'ඇණවුම් කළ භාණ්ඩ විස්තර',
    col_product: 'භාණ්ඩය',
    col_variant: 'ඇසුරුම',
    col_qty: 'ප්‍රමාණය',
    col_unit_price: 'ඒකක මිල',
    col_line_total: 'එකතුව',
    view_order_history: 'ඇණවුම් ඉතිහාසය බලන්න',
    continue_shopping: 'DINU MARKET හි සාප්පු සවාරිය දිගටම කරගෙන යන්න →'
  }
};

function tc(key) {
  const lang = normalizeLanguageCode(state.lang);
  const dict = CHECKOUT_I18N[lang] || CHECKOUT_I18N.en;
  return dict[key] || CHECKOUT_I18N.en[key] || key;
}

function getCategoryLabel(cat) {
  const dict = I18N_DICTIONARY[state.lang] || I18N_DICTIONARY.en;
  return (dict.categories && dict.categories[cat.slug]) || cat.name;
}

function getRegionLabel(reg) {
  const dict = I18N_DICTIONARY[state.lang] || I18N_DICTIONARY.en;
  return (dict.regions && dict.regions[reg.slug]) || reg.name;
}

function getProductLocalizedTitle(p) {
  if (p.i18n && p.i18n[state.lang] && p.i18n[state.lang].title) {
    return p.i18n[state.lang].title;
  }
  return p.title;
}

function getProductLocalizedDesc(p) {
  if (p.i18n && p.i18n[state.lang] && p.i18n[state.lang].description) {
    return p.i18n[state.lang].description;
  }
  return p.description;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast-msg';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3800);
}

const STATIC_FALLBACK_REGIONS = [
  {
    name: 'Philippines',
    name_he: 'הפיליפינים',
    slug: 'philippines',
    iso_code: 'PH',
    flag_emoji: '',
    hero_headline: 'Lasang bahay, dito sa Israel.',
    description: 'Your Sunday sinigang, Lucky Me pancit canton, Silver Swan sawsawan and day-off merienda delivered across Israel.',
    tile_image: 'images/brand/dinu-logo.png'
  },
  {
    name: 'Thailand',
    name_he: 'תאילנד',
    slug: 'thailand',
    iso_code: 'TH',
    flag_emoji: '',
    hero_headline: 'รสชาติบ้านเรา ส่งถึงอิสราเอล',
    description: 'Mama tom yum, Mae Ploy curry pastes, Chaokoh coconut milk and Hom Mali jasmine rice delivered across Israel.',
    tile_image: 'images/brand/dinu-logo.png'
  },
  {
    name: 'India',
    name_he: 'הודו',
    slug: 'india',
    iso_code: 'IN',
    flag_emoji: '',
    hero_headline: 'घर का स्वाद, अब इज़राइल में।',
    description: "Haldiram's biscuits and Gulab Jamun, Lal Qilla aged basmati rice, Rusky atta toast and natural cane jaggery delivered across Israel.",
    tile_image: 'images/brand/dinu-logo.png'
  },
  {
    name: 'Sri Lanka',
    name_he: 'סרי לנקה',
    slug: 'sri-lanka',
    iso_code: 'LK',
    flag_emoji: '',
    hero_headline: 'ගෙදර රසය, ඊශ්‍රායලයේදී.',
    description: 'Maliban biscuits, pure Ceylon kahata tea, katta sambol and roasted island curry spices delivered across Israel.',
    tile_image: 'images/brand/dinu-logo.png'
  }
];

const STATIC_FALLBACK_NAVIGATION = [
  {
    name: 'Shop by Region',
    name_he: 'קנייה לפי מדינה',
    slug: 'shop-by-region',
    subcategories: STATIC_FALLBACK_REGIONS.map((r) => ({ ...r, is_region: true }))
  },
  {
    name: 'Sweets',
    name_he: 'ממתקים וקינוחים',
    slug: 'sweets',
    subcategories: [
      { name: 'Chocolates', name_he: 'שוקולדים', slug: 'chocolates' },
      { name: 'Candy', name_he: 'סוכריות', slug: 'candy' },
      { name: 'Cookies', name_he: 'עוגיות וביסקוויטים', slug: 'cookies' },
      { name: 'Jelly', name_he: 'ג׳לי וקינוחי פרי', slug: 'jelly' },
      { name: 'Cakes', name_he: 'עוגות ומתוקים מסורתיים', slug: 'cakes' },
      { name: 'Mochi', name_he: 'מוצ׳י', slug: 'mochi' }
    ]
  },
  {
    name: 'Snacks',
    name_he: 'חטיפים מלוחים',
    slug: 'snacks',
    subcategories: [
      { name: 'Chips, Crisps & Puffs', name_he: 'צ׳יפס וחטיפים תפוחים', slug: 'chips-crisps-puffs' },
      { name: 'Crackers & Buns', name_he: 'קרקרים, טוסטים ומאפים', slug: 'crackers-buns' },
      { name: 'Seafood Snacks', name_he: 'חטיפי ים ואצות', slug: 'seafood-snacks' },
      { name: 'Nuts & Seeds', name_he: 'אגוזים, קטניות וגרעינים', slug: 'nuts-seeds' }
    ]
  },
  {
    name: 'Pantry',
    name_he: 'מזווה ובישול',
    slug: 'pantry',
    subcategories: [
      { name: 'Rice', name_he: 'אורז בסמטי ואורז אסייתי', slug: 'rice' },
      { name: 'Noodles', name_he: 'אטריות יבשות', slug: 'noodles' },
      { name: 'Flour', name_he: 'קמחים מיוחדים', slug: 'flour' },
      { name: 'Sugar', name_he: 'סוכר קנים וג׳אגרי טבעי', slug: 'sugar' }
    ]
  },
  {
    name: 'Drinks',
    name_he: 'משקאות ותה',
    slug: 'drinks',
    subcategories: [
      { name: 'Coffee', name_he: 'קפה קר ופחיות קפה', slug: 'coffee' },
      { name: 'Juice', name_he: 'מיצים ונקטר פירות טרופיים', slug: 'juice' },
      { name: 'Soy & Milk', name_he: 'משקאות סויה, קוקוס וחלב', slug: 'soy-milk' },
      { name: 'Tea', name_he: 'תה ירוק, צ׳אי וחליטות', slug: 'tea' },
      { name: 'Soda', name_he: 'משקאות מוגזים אסייתיים', slug: 'soda' }
    ]
  },
  {
    name: 'Canned & Jarred Goods',
    name_he: 'שימורים וצנצנות',
    slug: 'canned-jarred-goods',
    subcategories: [
      { name: 'Canned & Jarred Meats', name_he: 'שימורי בשר ודגים', slug: 'canned-jarred-meats' },
      { name: 'Canned & Jarred Vegetables', name_he: 'ירקות כבושים ומוחמצים', slug: 'canned-jarred-vegetables' },
      { name: 'Canned & Jarred Fruits', name_he: 'שימורי פירות ומתוקים בסירופ', slug: 'canned-jarred-fruits' }
    ]
  },
  {
    name: 'Sauce & Seasoning',
    name_he: 'רטבים ותבלינים',
    slug: 'sauce-seasoning',
    subcategories: [
      { name: 'Soy Sauces', name_he: 'רוטב סויה', slug: 'soy-sauces' },
      { name: 'Vinegars', name_he: 'חומץ אורז וחומץ קנים', slug: 'vinegars' },
      { name: 'Ketchups', name_he: 'קטשופ ורטבי עגבניות', slug: 'ketchups' },
      { name: 'Hot Sauces', name_he: 'רטבים חריפים ושמן צ׳ילי', slug: 'hot-sauces' },
      { name: 'Dressings', name_he: 'רטבים לסלט ושומשום', slug: 'dressings' },
      { name: 'Dipping Sauces', name_he: 'רטבי טבילה וצ׳ילי מתוק', slug: 'dipping-sauces' },
      { name: 'Spices & Seasonings', name_he: 'משחות קארי, מסאלה ותבלינים', slug: 'spices-seasonings' }
    ]
  },
  {
    name: 'Instant Foods',
    name_he: 'אוכל מהיר וראמן',
    slug: 'instant-foods',
    subcategories: [
      { name: 'Instant Noodles & Ramen', name_he: 'ראמן ואטריות להכנה מהירה', slug: 'instant-noodles-ramen' },
      { name: 'Hot Pot & Meals', name_he: 'ארוחות מוכנות והוט-פוט', slug: 'hot-pot-meals' },
      { name: 'Soups', name_he: 'מרקים מהירים', slug: 'soups' }
    ]
  }
];

const PLACEHOLDER_PRODUCT_IMG = '/images/brand/product-placeholder.svg';

/**
 * Product catalogue single source of truth is Supabase (`products` + `"Product Images"`).
 * No hardcoded static product catalogue or product image URLs are stored in frontend source code.
 */
try {
  localStorage.removeItem('dinu_catalog_products');
} catch { }

function getLocalProducts() {
  return [];
}

function saveLocalProducts() {
  // No-op: Supabase is the authoritative product catalogue store
}

function renderSkeletonCardsHtml(count = 4) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="product-card-skeleton" aria-hidden="true">
        <div class="skeleton-box" style="height:176px;"></div>
        <div class="skeleton-box" style="height:14px;width:55%;"></div>
        <div class="skeleton-box" style="height:20px;width:90%;"></div>
        <div class="skeleton-box" style="height:36px;width:100%;margin-top:8px;"></div>
      </div>
    `
    )
    .join('');
}

function recalculateLocalCart() {
  const cart = state.cart;
  const items = cart.items || [];
  let subtotal = 0;
  let count = 0;
  items.forEach((it) => {
    it.line_total_ils = Number((it.unit_price_ils * it.quantity).toFixed(2));
    subtotal += it.line_total_ils;
    count += Number(it.quantity);
  });
  cart.subtotal_ils = Number(subtotal.toFixed(2));
  cart.item_count = count;
  let discount = 0;
  if (cart.discount_code === 'WELCOME10') {
    discount = Number((subtotal * 0.1).toFixed(2));
  } else if (cart.discount_code === 'DINU25' && subtotal >= 200) {
    discount = 25;
  }
  cart.discount_amount_ils = discount;
  cart.discounted_subtotal_ils = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const zone = (state.shippingZones || []).find((z) => z.zone_code === state.checkout.zone_code) || {
    name_en: 'Gush Dan & Tel Aviv Metro',
    standard_rate_ils: 25,
    express_rate_ils: 45,
    locker_rate_ils: 15,
    free_threshold_ils: 250
  };
  cart.zone_name = zone.name_en;
  let ship = zone.standard_rate_ils || 25;
  if (state.checkout.delivery_method === 'express') ship = zone.express_rate_ils || 45;
  if (state.checkout.delivery_method === 'locker') ship = zone.locker_rate_ils || 15;
  if (zone.free_threshold_ils > 0 && cart.discounted_subtotal_ils >= zone.free_threshold_ils && state.checkout.delivery_method !== 'express') {
    ship = 0;
    cart.qualifies_for_free_shipping = true;
  } else {
    cart.qualifies_for_free_shipping = false;
  }
  if (cart.discount_code === 'FREESHIP') ship = 0;
  cart.shipping_cost_ils = count === 0 ? 0 : ship;
  cart.total_ils = count === 0 ? 0 : Number((cart.discounted_subtotal_ils + cart.shipping_cost_ils).toFixed(2));
  cart.vat_included_ils = Number(((cart.total_ils * 18) / 118).toFixed(2));
  localStorage.setItem('dinu_cart_fallback', JSON.stringify(cart));
  return cart;
}

async function apiFetch(url, options = {}) {
  try {
    if (window.location.protocol === 'file:') {
      throw new Error('local-mode');
    }
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const httpErr = new Error(data.error || `Request failed (${res.status})`);
      httpErr.isHttpError = true;
      httpErr.status = res.status;
      httpErr.data = data;
      throw httpErr;
    }
    return data;
  } catch (err) {
    if (err && err.isHttpError) {
      throw err;
    }
    const prods = getLocalProducts();
    const defaultZones = [
      { zone_code: 'IL-Z1', name_en: 'Gush Dan & Tel Aviv Metro', name_he: 'גוש דן ותל אביב', standard_rate_ils: 25, express_rate_ils: 45, locker_rate_ils: 15, free_threshold_ils: 250, estimated_days: '1–2 business days (Israel Only)' },
      { zone_code: 'IL-Z2', name_en: 'Sharon, Central & Shfela', name_he: 'השרון, מרכז והשפלה', standard_rate_ils: 29, express_rate_ils: 49, locker_rate_ils: 19, free_threshold_ils: 250, estimated_days: '1–3 business days (Israel Only)' },
      { zone_code: 'IL-Z3', name_en: 'Jerusalem, Haifa & North', name_he: 'ירושלים, חיפה והצפון', standard_rate_ils: 32, express_rate_ils: 55, locker_rate_ils: 19, free_threshold_ils: 280, estimated_days: '2–3 business days (Israel Only)' },
      { zone_code: 'IL-Z4', name_en: 'Beersheba & South', name_he: 'באר שבע והדרום', standard_rate_ils: 35, express_rate_ils: 59, locker_rate_ils: 22, free_threshold_ils: 300, estimated_days: '2–4 business days (Israel Only)' }
    ];
    if (url.startsWith('/api/bootstrap')) {
      if (!state.shippingZones || state.shippingZones.length === 0) state.shippingZones = defaultZones;
      return {
        navigation: STATIC_FALLBACK_NAVIGATION,
        regions: STATIC_FALLBACK_REGIONS,
        shipping_zones: state.shippingZones,
        payment_config: {
          order_cutoff_time: '14:00',
          support_email: 'support@dinumarket.co.il',
          support_phone: '054-812-4900',
          whatsapp_e164: '972548124900'
        },
        user: state.user,
        cart: recalculateLocalCart()
      };
    }
    if (url.startsWith('/api/products?')) {
      const qs = new URLSearchParams(url.split('?')[1] || '');
      let list = prods.filter((p) => (p.status || 'active') === 'active');
      const cat = qs.get('category');
      const sub = qs.get('subcategory');
      const reg = qs.get('region');
      const size = qs.get('size');
      const q = (qs.get('q') || '').toLowerCase();
      const vendor = qs.get('vendor');
      const dietary = qs.get('dietary');
      const inStock = qs.get('inStock') === 'true';
      const onSale = qs.get('onSale') === 'true';
      const maxPrice = Number(qs.get('maxPrice') || 150);
      const sort = qs.get('sort') || 'featured';
      if (cat) list = list.filter((p) => p.category_slug === cat);
      if (sub) list = list.filter((p) => p.subcategory_slug === sub);
      if (reg) list = list.filter((p) => p.region_slug === reg);
      if (size) list = list.filter((p) => (p.size_label || '') === size);
      if (vendor) list = list.filter((p) => p.vendor_brand === vendor);
      if (dietary) list = list.filter((p) => (p.dietary_tags || []).some((d) => (d ?? '').toLowerCase().includes((dietary ?? '').toLowerCase())));
      if (inStock) list = list.filter((p) => p.stock_quantity > 0);
      if (onSale) list = list.filter((p) => p.discount_percent > 0 || p.compare_at_price_ils);
      if (q) list = list.filter((p) => (p.title ?? '').toLowerCase().includes(q) || (p.title_he || '').includes(q) || (p.vendor_brand ?? '').toLowerCase().includes(q) || (p.barcode_ean || '').includes(q));
      list = list.filter((p) => p.price_ils <= maxPrice);
      if (sort === 'price-asc') list.sort((a, b) => a.price_ils - b.price_ils);
      else if (sort === 'price-desc') list.sort((a, b) => b.price_ils - a.price_ils);
      else if (sort === 'newest') list.sort((a, b) => (b.is_new_arrival || 0) - (a.is_new_arrival || 0));
      else if (sort === 'title-asc') list.sort((a, b) => a.title.localeCompare(b.title));
      else list.sort((a, b) => (b.sales_count || 0) - (a.sales_count || 0));
      const vendors = [...new Set(prods.map((p) => p.vendor_brand))];
      return { products: list, facets: { vendors } };
    }
    if (url.startsWith('/api/products/')) {
      const slug = decodeURIComponent(url.replace('/api/products/', '').split('/')[0]);
      const product = prods.find((p) => p.slug === slug) || prods[0];
      const region = STATIC_FALLBACK_REGIONS.find((r) => r.slug === product.region_slug) || STATIC_FALLBACK_REGIONS[0];
      const related_products = prods.filter((p) => p.slug !== product.slug && p.region_slug === product.region_slug).slice(0, 4);
      const savedReviews = JSON.parse(localStorage.getItem('dinu_reviews_' + slug) || '[]');
      if (options.method === 'POST' && url.endsWith('/reviews')) {
        const body = JSON.parse(options.body || '{}');
        savedReviews.unshift({
          author_name: state.user?.full_name || 'Verified Customer',
          rating: Number(body.rating || 5),
          title: body.title,
          body: body.body,
          is_verified_purchase: true
        });
        localStorage.setItem('dinu_reviews_' + slug, JSON.stringify(savedReviews));
        return { ok: true };
      }
      return { product, region, reviews: savedReviews, related_products };
    }
    if (url.startsWith('/api/search/predictive')) {
      const qs = new URLSearchParams(url.split('?')[1] || '');
      const q = (qs.get('q') || '').toLowerCase();
      return {
        products: prods.filter((p) => (p.title ?? '').toLowerCase().includes(q) || (p.vendor_brand ?? '').toLowerCase().includes(q) || (p.barcode_ean || '').includes(q)),
        categories: STATIC_FALLBACK_NAVIGATION.filter((c) => (c.name ?? '').toLowerCase().includes(q)),
        regions: STATIC_FALLBACK_REGIONS.filter((r) => (r.name ?? '').toLowerCase().includes(q))
      };
    }
    if (url === '/api/cart/items' && options.method === 'POST') {
      const body = JSON.parse(options.body || '{}');
      const p = prods.find((x) => x.id === body.product_id || x.slug === body.product_id);
      if (!p) throw new Error('Product not found');
      const qty = Math.max(1, Number(body.quantity || 1));
      if (qty > p.stock_quantity) throw new Error(`Only ${p.stock_quantity} in stock`);
      const existing = state.cart.items.find((i) => i.product_id === p.id && i.variant_code === (body.variant_code || 'single'));
      if (existing) {
        existing.quantity = Math.min(p.stock_quantity, existing.quantity + qty);
      } else {
        state.cart.items.push({
          cart_item_id: 'ci-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          product_id: p.id,
          sku: p.sku,
          title: p.title,
          primary_image_url: p.primary_image_url.replace(/^\//, ''),
          variant_code: body.variant_code || 'single',
          variant_label: 'Single Pack (' + (p.size_label || '1x') + ')',
          unit_price_ils: p.price_ils,
          quantity: qty,
          line_total_ils: Number((p.price_ils * qty).toFixed(2))
        });
      }
      return { cart: recalculateLocalCart(), message: `Added ${p.title} to your basket` };
    }
    if (url.startsWith('/api/cart/items/')) {
      const id = decodeURIComponent(url.replace('/api/cart/items/', ''));
      if (options.method === 'DELETE') {
        state.cart.items = state.cart.items.filter((i) => i.cart_item_id !== id);
      } else {
        const body = JSON.parse(options.body || '{}');
        const item = state.cart.items.find((i) => i.cart_item_id === id);
        if (item) item.quantity = Number(body.quantity);
      }
      return { cart: recalculateLocalCart() };
    }
    if (url === '/api/cart/discount') {
      const body = JSON.parse(options.body || '{}');
      const code = (body.code || '').toUpperCase().trim();
      if (!['WELCOME10', 'DINU25', 'FREESHIP'].includes(code)) {
        throw new Error('Invalid or expired promotional code');
      }
      state.cart.discount_code = code;
      return { cart: recalculateLocalCart(), message: `Promo code ${code} applied!` };
    }
    if (url.startsWith('/api/cart')) {
      return { cart: recalculateLocalCart() };
    }
    if (url === '/api/auth/login') {
      const body = JSON.parse(options.body || '{}');
      const isAdmin = body.email && body.email.toLowerCase().includes('admin');
      state.user = {
        id: isAdmin ? 'usr-admin' : 'usr-cust',
        email: body.email,
        full_name: isAdmin ? 'Dinu Market Administrator' : 'Maya Shapira',
        phone: '052-555-7890',
        role: isAdmin ? 'super_admin' : 'customer'
      };
      return { user: state.user, cart: recalculateLocalCart(), message: `Signed in as ${state.user.full_name}` };
    }
    if (url === '/api/auth/register') {
      const body = JSON.parse(options.body || '{}');
      state.user = {
        id: 'usr-' + Date.now(),
        email: body.email,
        full_name: body.full_name,
        phone: body.phone,
        role: 'customer',
        marketing_opt_in: !!body.marketing_opt_in
      };
      return { user: state.user, cart: recalculateLocalCart(), message: `Welcome to DINU MARKET, ${state.user.full_name}!` };
    }
    if (url === '/api/auth/logout') {
      state.user = null;
      return { cart: recalculateLocalCart(), message: 'Signed out' };
    }
    if (url === '/api/checkout/place-order') {
      const body = JSON.parse(options.body || '{}');
      if (body.country && body.country !== 'Israel') {
        throw new Error('DINU MARKET delivers within Israel only. International shipping outside Israel is not available.');
      }
      if (body.card_last4 === '0000') {
        throw new Error('Payment declined by issuing bank. Order was not marked as paid.');
      }
      // Atomic stock check & deduction
      state.cart.items.forEach((ci) => {
        const p = prods.find((x) => x.id === ci.product_id);
        if (p) {
          if (p.stock_quantity < ci.quantity) throw new Error(`Insufficient stock for ${p.title}`);
          p.stock_quantity -= ci.quantity;
        }
      });
      saveLocalProducts(prods);
      const ord = {
        id: 'ord-' + Date.now(),
        order_number: 'DM-IL-' + Math.floor(100000 + Math.random() * 900000),
        tax_invoice_number: 'INV-IL-' + Math.floor(10000 + Math.random() * 90000),
        transaction_ref: 'TXN-PCI-' + Math.random().toString(36).slice(2, 10).toUpperCase(),
        customer_name: body.recipient_name || `${body.first_name || ''} ${body.last_name || ''}`.trim() || state.user?.full_name || 'Guest Customer',
        customer_email: body.email || state.user?.email || 'customer@dinumarket.co.il',
        customer_phone: body.phone,
        status: 'Payment Received',
        payment_status: 'captured',
        payment_method: body.payment_method || 'credit_card',
        installments: Number(body.installments || 1),
        card_last4: body.card_last4 || '4242',
        zone_code: body.zone_code || 'IL-Z1',
        delivery_method: body.delivery_method || 'standard',
        shipping_address: {
          first_name: body.first_name || '',
          last_name: body.last_name || '',
          recipient_name: body.recipient_name || `${body.first_name || ''} ${body.last_name || ''}`.trim(),
          phone: body.phone,
          country: 'Israel',
          city: body.city,
          street_address: `${body.street_address} ${body.building_number || ''}`.trim(),
          apartment_floor: body.apartment_floor || '',
          postal_code: body.postal_code || ''
        },
        items: [...state.cart.items],
        subtotal_ils: state.cart.subtotal_ils,
        discount_amount_ils: state.cart.discount_amount_ils,
        shipping_cost_ils: state.cart.shipping_cost_ils,
        vat_included_ils: state.cart.vat_included_ils,
        total_ils: state.cart.total_ils,
        carrier_name: 'HFD Domestic Courier Israel',
        tracking_number: 'IL-TRK-' + Math.floor(1000000 + Math.random() * 9000000),
        created_at: new Date().toISOString()
      };
      state.accountData.orders.unshift(ord);
      localStorage.setItem('dinu_orders_fallback', JSON.stringify(state.accountData.orders));
      state.cart.items = [];
      state.cart.discount_code = '';
      recalculateLocalCart();
      return { order: ord, cart: state.cart, message: `Order ${ord.order_number} confirmed!` };
    }
    if (url === '/api/account') {
      return {
        user: state.user,
        addresses: state.accountData.addresses,
        orders: state.accountData.orders
      };
    }
    // Admin product endpoints must strictly use live Supabase data — never fall back to local mock products
    if (url.startsWith('/api/admin/overview') || url.startsWith('/api/admin/products') || url.startsWith('/api/admin/barcode-lookup')) {
      throw err;
    }
    if (url.startsWith('/api/admin/orders/') && url.endsWith('/status')) {
      const id = decodeURIComponent(url.replace('/api/admin/orders/', '').replace('/status', ''));
      const body = JSON.parse(options.body || '{}');
      const ord = state.accountData.orders.find((o) => o.id === id);
      if (ord) {
        ord.status = body.status;
        if (body.tracking_number) ord.tracking_number = body.tracking_number;
        localStorage.setItem('dinu_orders_fallback', JSON.stringify(state.accountData.orders));
      }
      return { message: `Order status updated to ${body.status}` };
    }
    throw err;
  }
}

const app = {
  async init() {
    try {
      const arrivalsEl = document.getElementById('newArrivalsGrid');
      if (arrivalsEl) arrivalsEl.innerHTML = renderSkeletonCardsHtml(4);

      const boot = await apiFetch('/api/bootstrap');
      state.navigation = boot.navigation || STATIC_FALLBACK_NAVIGATION;
      const rawRegions = boot.regions && boot.regions.length > 0 ? boot.regions : STATIC_FALLBACK_REGIONS;
      state.regions = KITCHEN_ORDER.map(
        (slug) => rawRegions.find((r) => r.slug === slug) || STATIC_FALLBACK_REGIONS.find((r) => r.slug === slug)
      ).filter(Boolean);
      state.shippingZones = boot.shipping_zones || [];
      state.paymentConfig = boot.payment_config || {};
      state.testMode = boot.test_mode || {
        enabled: false,
        payment_provider_mode: 'live',
        order_email_override: '',
        default_payment: null
      };
      if (state.testMode.enabled && state.testMode.default_payment) {
        const dp = state.testMode.default_payment;
        state.checkout.payment_method = dp.payment_method || 'credit_card';
        state.checkout.cardholder_name = dp.cardholder_name || 'Test Customer';
        state.checkout.card_last4 = dp.card_last4 || '4242';
        state.checkout.card_expiry = dp.card_expiry || '12/29';
        state.checkout.card_cvv = dp.card_cvv || '123';
        state.checkout.installments = dp.installments || 1;
      } else {
        state.checkout.cardholder_name = '';
        state.checkout.card_last4 = '';
        state.checkout.card_expiry = '';
        state.checkout.card_cvv = '';
      }
      state.user = boot.user || null;
      state.cart = boot.cart || state.cart;
      state.rlsBlockingAnonRead = Boolean(boot.catalogue_meta?.rls_blocking_anon_read);
      state.catalogueError = boot.catalogue_meta?.error || null;

      const allData = await apiFetch('/api/products?limit=0');
      state.allProducts = allData.products || [];
      state.catalogueError = allData.catalogue_error || state.catalogueError;
      state.rlsBlockingAnonRead = Boolean(allData.rls_blocking_anon_read || state.rlsBlockingAnonRead);
      await this.loadBackInStockPublic();

      const storedLang = getStoredLanguage();
      state.lang = storedLang;
      state.userExplicitLang = true;

      this.syncLiveDeliveryBanner();
      this.setLanguage(state.lang, false);

      // Keep language synchronized across browser tabs if changed in another tab
      window.addEventListener('storage', (ev) => {
        if (ev.key === 'dinu_lang' && ev.newValue) {
          const synced = normalizeLanguageCode(ev.newValue);
          if (synced !== state.lang) {
            this.setLanguage(synced, false);
          }
        }
      });
      this.syncHeaderHeight();
      const headerEl = document.querySelector('.site-header');
      if (headerEl && typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => this.syncHeaderHeight()).observe(headerEl);
      }
      window.addEventListener('resize', () => {
        this.syncHeaderHeight();
        this.updateBackInStockCarouselArrows();
        if (state.currentView === 'admin') {
          this.syncAdminCatalogueScrollContainer();
          this.syncAdminBackInStockScrollContainer();
          this.syncAdminOrdersScrollContainer();
        }
      });
      await this.loadProducts();

      this.applyLocationRoute(window.location.pathname, false, window.location.search);
      window.addEventListener('popstate', () => {
        this.applyLocationRoute(window.location.pathname, false, window.location.search);
      });
      if (!this._catalogNavOutsideBound) {
        this._catalogNavOutsideBound = true;
        document.addEventListener('click', (e) => {
          if (!e.target.closest('.catalog-nav-dropdown')) {
            this.closeCatalogNavDropdowns();
          }
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') this.closeCatalogNavDropdowns();
        });
      }

      this.initSupabaseRealtime(boot.supabase_realtime);

      document.addEventListener('visibilitychange', () => {
        if (state.currentView === 'admin' && (state.adminAddProductOpen || state.adminProductFormMode)) {
          return;
        }
        if (document.visibilityState === 'visible' && Date.now() - state.lastVisibilityRefreshAt > 15_000) {
          state.lastVisibilityRefreshAt = Date.now();
          this.handleRealtimeCatalogueUpdate();
        }
      });

      document.addEventListener('click', (e) => {
        const sc = document.querySelector('.search-container');
        const dd = document.getElementById('predictiveDropdown');
        if (sc && dd && !sc.contains(e.target)) {
          dd.style.display = 'none';
        }
        const lc = document.getElementById('langPillContainer');
        const lm = document.getElementById('langMenuPopover');
        const lb = document.getElementById('langPillBtn');
        if (lc && lm && !lc.contains(e.target)) {
          lm.style.display = 'none';
          if (lb) lb.setAttribute('aria-expanded', 'false');
        }
        const abs = document.getElementById('adminBarcodeSearchWrap');
        if (abs && state.adminBarcodeSearchDropdownOpen && !abs.contains(e.target)) {
          this.closeAdminBarcodeDropdown();
        }
      });
    } catch (err) {
      console.error('Initialization error:', err);
    }
  },

  initSupabaseRealtime(realtimeCfg) {
    if (!realtimeCfg || !realtimeCfg.url || !realtimeCfg.publishableKey) return;
    if (!window.supabase || typeof window.supabase.createClient !== 'function') return;
    try {
      const sbClient = window.supabase.createClient(realtimeCfg.url, realtimeCfg.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      state.sbClient = sbClient;

      // Subscribe to live product changes on public.products
      state.realtimeChannel = sbClient
        .channel('dinu-products-live')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: realtimeCfg.table || 'products'
          },
          () => {
            this.handleRealtimeCatalogueUpdate();
          }
        )
        .subscribe();

      // Restore any persisted Supabase Auth session & sync public.customers + public.cart_items
      sbClient.auth
        .getSession()
        .then(async ({ data }) => {
          if (data?.session?.user) {
            await this.hydrateSupabaseCustomerSession(data.session.user);
          }
        })
        .catch(() => { });

      sbClient.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          await this.hydrateSupabaseCustomerSession(session.user);
        } else if (event === 'SIGNED_OUT' && state.user?.auth_provider === 'supabase') {
          state.user = null;
          this.updateHeaderState();
        }
      });
    } catch (err) {
      console.warn('Supabase client initialization warning:', err.message);
    }
  },

  isSupabaseAuthed() {
    return Boolean(state.sbClient && state.user && state.user.auth_provider === 'supabase' && state.user.id);
  },

  readGuestCartStorage() {
    try {
      const raw = localStorage.getItem('dinu_guest_cart_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  writeGuestCartStorage(items) {
    try {
      const minimal = (items || [])
        .map((it) => ({
          product_id: String(it.product_id),
          quantity: Math.max(1, parseInt(it.quantity || 1, 10))
        }))
        .filter((it) => it.product_id && it.quantity > 0);
      localStorage.setItem('dinu_guest_cart_v1', JSON.stringify(minimal));
    } catch { }
  },

  clearGuestCartStorage() {
    try {
      localStorage.removeItem('dinu_guest_cart_v1');
    } catch { }
  },

  buildHydratedCartFromRows(rows) {
    const prodById = new Map((state.allProducts || []).map((p) => [String(p.id), p]));
    const items = [];
    let subtotal = 0;
    let itemCount = 0;

    for (const r of rows || []) {
      const prod = prodById.get(String(r.product_id));
      if (!prod) continue;
      const qty = Math.max(1, parseInt(r.quantity || 1, 10));
      const hasSpecial = Boolean(prod.has_special_price && Number(prod.special_price_ils) > 0);
      const unitPrice = Number(Number(hasSpecial ? prod.special_price_ils : prod.price_ils).toFixed(2));
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal += lineTotal;
      itemCount += qty;
      items.push({
        cart_item_id: String(r.id ?? r.product_id),
        product_id: String(prod.id),
        barcode: String(prod.barcode_ean || prod.barcode || ''),
        volume_weight: String(prod.volume_weight || prod.size_label || ''),
        title: prod.title || prod.product_name || '',
        slug: prod.slug || '',
        vendor_brand: prod.vendor_brand || '',
        primary_image_url: prod.primary_image_url || PLACEHOLDER_PRODUCT_IMG,
        variant_code: 'single',
        variant_label: 'Single Pack',
        quantity: qty,
        unit_price_ils: unitPrice,
        regular_price_ils: Number(prod.regular_price_ils ?? prod.price_ils ?? unitPrice),
        special_price_ils: hasSpecial ? Number(prod.special_price_ils) : null,
        has_special_price: hasSpecial,
        line_total_ils: lineTotal
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    const activeZone =
      (state.shippingZones || []).find((z) => z.zone_code === state.checkout.zone_code) ||
      (state.shippingZones || [])[0] ||
      { standard_rate_ils: 29, locker_rate_ils: 19, free_threshold_ils: 250 };
    const freeThreshold = Number(activeZone.free_threshold_ils || 250);
    const qualifiesFree = subtotal >= freeThreshold;
    const deliveryFee =
      items.length === 0
        ? 0
        : qualifiesFree
          ? 0
          : state.checkout.delivery_method === 'locker'
            ? Number(activeZone.locker_rate_ils || 19)
            : state.checkout.delivery_method === 'express'
              ? Number(activeZone.standard_rate_ils || 29) + 15
              : Number(activeZone.standard_rate_ils || 29);
    const total = Number((subtotal + deliveryFee).toFixed(2));
    const vatIncluded = Number((total - total / 1.18).toFixed(2));

    return {
      items,
      item_count: itemCount,
      subtotal_ils: subtotal,
      discounted_subtotal_ils: subtotal,
      discount_code: null,
      discount_amount_ils: 0,
      shipping_cost_ils: deliveryFee,
      qualifies_for_free_shipping: qualifiesFree,
      vat_included_ils: vatIncluded,
      total_ils: total
    };
  },

  async hydrateSupabaseCustomerSession(authUser) {
    if (!state.sbClient || !authUser?.id) return null;
    try {
      const meta = authUser.user_metadata || {};
      const fallbackName = String(meta.full_name || authUser.email?.split('@')[0] || 'Customer').trim();
      const fallbackPhone = String(meta.phone || '').trim();

      let { data: profile, error } = await state.sbClient
        .from('customers')
        .select('id, full_name, email, phone, default_address, city, postal_code, delivery_notes, role')
        .eq('id', authUser.id)
        .maybeSingle();

      if (error || !profile) {
        const upsertPayload = {
          id: authUser.id,
          full_name: fallbackName,
          email: String(authUser.email || '').toLowerCase(),
          phone: fallbackPhone || null,
          role: 'customer'
        };
        const up = await state.sbClient
          .from('customers')
          .upsert(upsertPayload, { onConflict: 'id' })
          .select('id, full_name, email, phone, default_address, city, postal_code, delivery_notes, role')
          .single();
        profile = up.data || upsertPayload;
      }

      state.user = {
        ...profile,
        auth_provider: 'supabase'
      };

      // Pre-fill checkout fields from public.customers
      if (profile.full_name) {
        const parts = profile.full_name.split(' ');
        state.checkout.first_name = parts[0] || '';
        state.checkout.last_name = parts.slice(1).join(' ') || '';
        state.checkout.recipient_name = profile.full_name;
      }
      if (profile.email) state.checkout.email = profile.email;
      if (profile.phone) state.checkout.phone = profile.phone;
      if (profile.default_address) state.checkout.street_address = profile.default_address;
      if (profile.city) state.checkout.city = profile.city;
      if (profile.postal_code) state.checkout.postal_code = profile.postal_code;
      if (profile.delivery_notes) state.checkout.delivery_notes = profile.delivery_notes;

      await this.mergeGuestCartToSupabase(authUser.id);
      await this.loadSupabaseCart(authUser.id);

      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderHomepageSections();
      this.renderProductGrid();
      return state.user;
    } catch (err) {
      console.warn('Customer profile hydration warning:', err.message);
      return null;
    }
  },

  async mergeGuestCartToSupabase(customerId) {
    if (!state.sbClient || !customerId) return;
    const guestItems = this.readGuestCartStorage();
    if (guestItems.length === 0) return;

    try {
      const { data: existingRows } = await state.sbClient
        .from('cart_items')
        .select('id, product_id, quantity')
        .eq('customer_id', customerId);

      const byProd = new Map((existingRows || []).map((r) => [String(r.product_id), r]));
      for (const gi of guestItems) {
        const pid = Number(gi.product_id);
        if (!Number.isInteger(pid) || pid <= 0) continue;
        const existing = byProd.get(String(pid));
        const nextQty = (existing ? Number(existing.quantity || 0) : 0) + Math.max(1, parseInt(gi.quantity || 1, 10));
        if (existing) {
          await state.sbClient
            .from('cart_items')
            .update({ quantity: nextQty, updated_at: new Date().toISOString() })
            .eq('id', existing.id);
        } else {
          await state.sbClient.from('cart_items').insert({
            customer_id: customerId,
            product_id: pid,
            quantity: nextQty
          });
        }
      }
      this.clearGuestCartStorage();
    } catch (err) {
      console.warn('Guest cart merge warning:', err.message);
    }
  },

  async loadSupabaseCart(customerId) {
    if (!state.sbClient || !customerId) return state.cart;
    try {
      const { data: rows, error } = await state.sbClient
        .from('cart_items')
        .select('id, customer_id, product_id, quantity, updated_at')
        .eq('customer_id', customerId)
        .order('updated_at', { ascending: false });
      if (!error && Array.isArray(rows)) {
        state.cart = this.buildHydratedCartFromRows(rows);
      }
    } catch (err) {
      console.warn('Load Supabase cart warning:', err.message);
    }
    return state.cart;
  },

  handleRealtimeCatalogueUpdate() {
    if (state.realtimeDebounceTimer) clearTimeout(state.realtimeDebounceTimer);
    state.realtimeDebounceTimer = setTimeout(async () => {
      try {
        await apiFetch('/api/catalogue/revalidate', { method: 'POST' }).catch(() => { });
        const [allData, cartData] = await Promise.all([
          apiFetch('/api/products?limit=0&refresh=1'),
          apiFetch('/api/cart')
        ]);
        state.allProducts = allData.products || [];
        state.catalogueError = allData.catalogue_error || null;
        state.rlsBlockingAnonRead = Boolean(allData.rls_blocking_anon_read);
        if (cartData?.cart) {
          state.cart = cartData.cart;
          this.updateHeaderState();
          this.renderCartDrawer();
        }
        this.renderHomepageSections();
        if (state.currentView === 'shop') {
          await this.loadProducts({ refresh: true });
        } else if (state.currentView === 'region' && state.activeRegionPage) {
          await this.loadRegionalCatalogProducts({ refresh: true });
        } else if (state.currentView === 'admin' && !state.adminAddProductOpen && !state.adminProductFormMode) {
          await this.loadAndRenderAdminView();
        }
      } catch (e) {
        console.warn('Catalogue refresh skipped:', e.message);
      }
    }, 450);
  },

  applyLocationRoute(pathname, scrollToTop = true, search = window.location.search) {
    const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
    const validCategories = new Set([
      'sweets',
      'snacks',
      'pantry',
      'drinks',
      'canned-jarred-goods',
      'sauce-seasoning',
      'instant-foods'
    ]);
    let urlCategory = '';
    try {
      const sp = new URLSearchParams(search || '');
      const rawCat = String(sp.get('category') || '').trim().toLowerCase();
      if (validCategories.has(rawCat)) urlCategory = rawCat;
    } catch {}

    if (KITCHEN_PATH_TO_SLUG[cleanPath]) {
      this.openRegionalPage(KITCHEN_PATH_TO_SLUG[cleanPath], false, urlCategory);
      return;
    }
    if (cleanPath === '/shop') {
      this.openShopView({ pushUrl: false, category: urlCategory, scrollToTop });
      return;
    }
    state.activeRegionPage = null;
    this.switchView('storefront', scrollToTop, false);
  },

  syncLiveDeliveryBanner() {
    const { cutoff, freeThreshold, email, phoneDisplay, whatsappE164 } = getSupportDetails();
    const cutDesk = document.getElementById('liveCutoffDesktop');
    const cutMob = document.getElementById('liveCutoffMobile');
    const freeEl = document.getElementById('liveFreeThresh');
    if (cutDesk) cutDesk.textContent = cutoff;
    if (cutMob) cutMob.textContent = cutoff;
    if (freeEl) freeEl.textContent = String(freeThreshold);

    const footerEmail = document.getElementById('footerSupportEmail');
    if (footerEmail) {
      footerEmail.textContent = email;
      footerEmail.href = `mailto:${email}`;
    }
    const footerPhone = document.getElementById('footerSupportPhone');
    if (footerPhone) {
      footerPhone.textContent = phoneDisplay;
      footerPhone.href = `tel:+${whatsappE164}`;
    }
  },

  syncWhatsAppLinks() {
    const contextKey = state.currentView === 'region' && state.activeRegionPage ? state.activeRegionPage : state.lang;
    const url = getWhatsAppUrl(contextKey);
    ['headerWhatsappBtn', 'homeWhatsappBandBtn', 'footerWhatsappLink', 'mobileFloatingWhatsapp'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.href = url;
    });
  },

  syncHeaderHeight() {
    const headerEl = document.querySelector('.site-header');
    if (headerEl) {
      const h = Math.round(headerEl.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--site-header-height', `${h}px`);
      }
    }
  },

  updateHeaderState() {
    const countEl = document.getElementById('headerCartCount');
    const totalEl = document.getElementById('headerCartTotal');
    const accLabel = document.getElementById('accountHeaderLabel');
    const accWrap = document.getElementById('accountMenuWrap');
    const adminBtn = document.getElementById('adminHeaderBtn');

    if (countEl) countEl.textContent = state.cart.item_count || 0;
    if (totalEl) totalEl.textContent = `₪${Number(state.cart.total_ils || 0).toFixed(2)}`;

    if (state.user) {
      if (accLabel) accLabel.textContent = state.user.full_name.split(' ')[0];
      if (accWrap) accWrap.classList.add('has-user');
      if (adminBtn) {
        if (['admin', 'super_admin', 'catalog_manager', 'fulfillment_staff', 'support_agent'].includes(state.user.role)) {
          adminBtn.style.display = 'inline-flex';
        } else {
          adminBtn.style.display = 'none';
        }
      }
    } else {
      if (accLabel) accLabel.textContent = t('sign_in_register');
      if (accWrap) accWrap.classList.remove('has-user');
      if (adminBtn) adminBtn.style.display = 'none';
    }
  },

  toggleLanguageMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById('langMenuPopover');
    const btn = document.getElementById('langPillBtn');
    if (!menu) return;
    const isOpen = menu.style.display === 'flex';
    menu.style.display = isOpen ? 'none' : 'flex';
    if (btn) btn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
  },

  updateLanguagePillUi() {
    const lang = normalizeLanguageCode(state.lang);
    const meta = SUPPORTED_LANGUAGES[lang] || SUPPORTED_LANGUAGES.en;
    const pillLbl = document.getElementById('langPillLabel');
    if (pillLbl) {
      if (lang === 'he') {
        pillLbl.innerHTML = `<span lang="he" dir="rtl">עב</span> · EN`;
      } else {
        pillLbl.innerHTML = `${escapeHtml(meta.short)} · <span lang="he" dir="rtl">עב</span>`;
      }
    }
    const menu = document.getElementById('langMenuPopover');
    if (menu) {
      menu.querySelectorAll('button[data-lang]').forEach((optBtn) => {
        const isCurrent = optBtn.getAttribute('data-lang') === lang;
        optBtn.classList.toggle('active', isCurrent);
        optBtn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
      });
    }
  },

  setLanguage(langCode, persist = true) {
    const seq = ++state.langSwitchSeq;
    const safeLang = normalizeLanguageCode(langCode);
    const meta = SUPPORTED_LANGUAGES[safeLang] || SUPPORTED_LANGUAGES.en;
    const isRtl = meta.dir === 'rtl';

    state.lang = safeLang;
    if (persist) {
      state.userExplicitLang = true;
      persistLanguage(safeLang);
    }

    document.documentElement.lang = safeLang;
    document.documentElement.dir = meta.dir;
    if (document.body) {
      document.body.setAttribute('data-lang', safeLang);
      document.body.setAttribute('dir', meta.dir);
    }

    const sel = document.getElementById('langSelector');
    if (sel && sel.value !== safeLang) sel.value = safeLang;

    const menu = document.getElementById('langMenuPopover');
    const btn = document.getElementById('langPillBtn');
    if (menu) menu.style.display = 'none';
    if (btn) btn.setAttribute('aria-expanded', 'false');

    this.updateLanguagePillUi();

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(key);
        el.setAttribute('lang', safeLang);
        el.setAttribute('dir', meta.dir);
      }
    });

    const backInStockSec = document.getElementById('backInStockSection');
    if (backInStockSec) backInStockSec.setAttribute('dir', meta.dir);
    const siteFooter = document.getElementById('siteFooter');
    if (siteFooter) siteFooter.setAttribute('dir', meta.dir);

    const searchInput = document.getElementById('globalSearchInput');
    if (searchInput) {
      searchInput.placeholder = t('search_placeholder');
      searchInput.dir = meta.dir;
    }
    const mobSearchInput = document.getElementById('mobileSearchInput');
    if (mobSearchInput) {
      mobSearchInput.placeholder = t('search_placeholder');
      mobSearchInput.dir = meta.dir;
    }
    document.querySelectorAll('.search-submit-btn').forEach((sb) => {
      sb.setAttribute('aria-label', t('search_btn'));
    });

    const safeRender = (label, fn) => {
      if (seq !== state.langSwitchSeq) return;
      try {
        fn();
      } catch (err) {
        console.error(`[LanguageManager] Failed to update ${label} for "${safeLang}":`, err);
      }
    };

    safeRender('WhatsApp links', () => this.syncWhatsAppLinks());
    safeRender('header', () => this.updateHeaderState());
    safeRender('navigation', () => this.renderNavigation());
    safeRender('header kitchen pills', () => this.renderHeaderKitchenPills());
    safeRender('homepage sections', () => this.renderHomepageSections());
    safeRender('region strip', () => this.renderRegionStrip());
    safeRender('filter dropdowns', () => this.populateFilterDropdowns());
    safeRender('product grid', () => this.renderProductGrid());
    safeRender('cart drawer', () => this.renderCartDrawer());

    if (state.currentView === 'region' && state.activeRegionPage) {
      safeRender('regional page', () => this.renderRegionalPage());
    }
    if (state.currentView === 'checkout') {
      safeRender('checkout view', () => this.renderCheckoutView());
    }
    if (state.currentView === 'account') {
      safeRender('account view', () => {
        if (typeof this.renderAccountView === 'function') {
          this.renderAccountView();
        } else {
          this.loadAndRenderAccountView();
        }
      });
    }
    if (state.currentView === 'admin' && state.adminData) {
      safeRender('admin view', () => this.renderAdminViewFromData(state.adminData));
    }

    // Re-render any currently open modal so active pop-ups immediately reflect the new language
    const pdpBd = document.getElementById('pdpModalBackdrop');
    if (pdpBd && pdpBd.style.display === 'flex' && state.activePdpProductId) {
      safeRender('PDP modal', () => this.openPdpModal(state.activePdpProductId));
    }
    const genericBd = document.getElementById('genericModalBackdrop');
    if (genericBd && genericBd.style.display === 'flex') {
      if (state.activePolicyModalType) {
        safeRender('policy modal', () => this.showPolicyModal(state.activePolicyModalType));
      } else if (state.activeAuthModalMode) {
        safeRender('auth modal', () => this.openAuthModal(state.activeAuthModalMode));
      }
    }

    if (isRtl) {
      document.documentElement.classList.add('is-rtl');
    } else {
      document.documentElement.classList.remove('is-rtl');
    }
  },

  setKitchenViewLang(langCode) {
    this.setLanguage(langCode, true);
  },

  toggleMobileSearch() {
    const drawer = document.getElementById('mobileSearchDrawer');
    if (!drawer) return;
    const isHidden = drawer.style.display === 'none' || !drawer.style.display;
    drawer.style.display = isHidden ? 'block' : 'none';
    this.syncHeaderHeight();
    if (isHidden) {
      document.getElementById('mobileSearchInput')?.focus();
    }
  },

  handleMobileSearchSubmit(e) {
    e.preventDefault();
    const input = document.getElementById('mobileSearchInput');
    const q = (input?.value || '').trim();
    const globalInput = document.getElementById('globalSearchInput');
    if (globalInput) globalInput.value = q;
    const drawer = document.getElementById('mobileSearchDrawer');
    if (drawer) drawer.style.display = 'none';
    state.filters.tripBox = false;
    state.filters.q = q;
    this.switchView('shop', true);
    this.loadProducts();
  },

  getActiveCatalogCategory() {
    if (state.currentView === 'region') {
      return String(state.regionPageFilters?.category || '');
    }
    if (state.currentView === 'shop') {
      return String(state.filters?.category || '');
    }
    return '';
  },

  syncCatalogUrl(pushUrl = true) {
    if (!pushUrl || window.location.protocol === 'file:') return;
    let targetPath = '/';
    let activeCat = '';
    if (state.currentView === 'shop') {
      targetPath = '/shop';
      activeCat = String(state.filters?.category || '');
    } else if (state.currentView === 'region' && state.activeRegionPage) {
      targetPath = KITCHEN_SLUG_TO_PATH[state.activeRegionPage] || '/ph';
      activeCat = String(state.regionPageFilters?.category || '');
    } else if (state.currentView !== 'storefront') {
      return;
    }

    const qs = activeCat ? `?category=${encodeURIComponent(activeCat)}` : '';
    const nextUrl = `${targetPath}${qs}`;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== nextUrl) {
      try {
        window.history.pushState(
          { view: state.currentView, region: state.activeRegionPage, category: activeCat },
          '',
          nextUrl
        );
      } catch {}
    }
  },

  closeCatalogNavDropdowns() {
    ['catalogNavCountry', 'catalogNavCategory'].forEach((prefix) => {
      const btn = document.getElementById(`${prefix}Btn`);
      const menu = document.getElementById(`${prefix}Menu`);
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (menu) menu.classList.remove('open');
    });
  },

  toggleCatalogNavDropdown(which, event) {
    if (event) event.stopPropagation();
    const prefix = which === 'category' ? 'catalogNavCategory' : 'catalogNavCountry';
    const other = which === 'category' ? 'catalogNavCountry' : 'catalogNavCategory';
    const btn = document.getElementById(`${prefix}Btn`);
    const menu = document.getElementById(`${prefix}Menu`);
    const otherBtn = document.getElementById(`${other}Btn`);
    const otherMenu = document.getElementById(`${other}Menu`);
    if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
    if (otherMenu) otherMenu.classList.remove('open');
    if (!btn || !menu) return;
    const willOpen = !menu.classList.contains('open');
    menu.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  },

  selectCatalogNavCountry(regionSlug) {
    const activeCat = this.getActiveCatalogCategory();
    this.closeCatalogNavDropdowns();
    if (!regionSlug) {
      this.openShopView({ pushUrl: true, category: activeCat, scrollToTop: true });
      return;
    }
    this.openRegionalPage(regionSlug, true, activeCat);
  },

  selectCatalogNavCategory(catSlug) {
    const nextCat = String(catSlug || '');
    this.closeCatalogNavDropdowns();
    if (state.currentView === 'region') {
      state.regionPageFilters.category = nextCat;
      state.regionPageFilters.subcategory = '';
      this.renderHeaderKitchenPills();
      this.syncCatalogUrl(true);
      this.loadRegionalCatalogProducts();
      return;
    }
    state.filters.tripBox = false;
    state.filters.category = nextCat;
    state.filters.subcategory = '';
    this.renderHeaderKitchenPills();
    this.syncCatalogUrl(true);
    this.loadProducts();
  },

  renderHeaderKitchenPills() {
    const slot = document.getElementById('headerKitchenPillsSlot');
    if (!slot) return;

    const COUNTRY_ORDER = ['india', 'thailand', 'sri-lanka', 'philippines'];
    const CATEGORY_ORDER = [
      'sweets',
      'snacks',
      'pantry',
      'drinks',
      'canned-jarred-goods',
      'sauce-seasoning',
      'instant-foods'
    ];

    const activeCountrySlug =
      state.currentView === 'region' && state.activeRegionPage ? state.activeRegionPage : '';
    const activeCatSlug = this.getActiveCatalogCategory();

    const getCountryDisplay = (slug) => {
      if (!slug) {
        return {
          flagHtml: '<span aria-hidden="true">🌐</span>',
          label: t('nav_all_regions')
        };
      }
      const regObj = state.regions.find((r) => r.slug === slug) || {
        slug,
        name: KITCHEN_STOREFRONTS[slug]?.name || slug
      };
      return {
        flagHtml: `<img src="${escapeHtml(REGION_FLAG_URLS[slug])}" alt="" class="catalog-nav-flag" />`,
        label: getRegionLabel(regObj)
      };
    };

    const getCategoryDisplay = (slug) => {
      if (!slug) return t('nav_all_products');
      const navCat = state.navigation.find((c) => c.slug === slug) || { slug, name: slug };
      return getCategoryLabel(navCat);
    };

    const selectedCountry = getCountryDisplay(activeCountrySlug);
    const selectedCategoryLabel = getCategoryDisplay(activeCatSlug);

    const countryOptionsHtml = [
      `
        <button
          type="button"
          role="menuitemradio"
          aria-checked="${!activeCountrySlug ? 'true' : 'false'}"
          class="catalog-nav-option ${!activeCountrySlug ? 'selected' : ''}"
          onclick="app.selectCatalogNavCountry('')"
        >
          <span class="catalog-nav-option-main">
            <span aria-hidden="true">🌐</span>
            <span>${escapeHtml(t('nav_all_regions'))}</span>
          </span>
          ${!activeCountrySlug ? '<span aria-hidden="true">✓</span>' : ''}
        </button>
      `,
      ...COUNTRY_ORDER.map((slug) => {
        const disp = getCountryDisplay(slug);
        const isSel = activeCountrySlug === slug;
        return `
          <button
            type="button"
            role="menuitemradio"
            aria-checked="${isSel ? 'true' : 'false'}"
            class="catalog-nav-option ${isSel ? 'selected' : ''}"
            onclick="app.selectCatalogNavCountry('${escapeHtml(slug)}')"
          >
            <span class="catalog-nav-option-main">
              ${disp.flagHtml}
              <span>${escapeHtml(disp.label)}</span>
            </span>
            ${isSel ? '<span aria-hidden="true">✓</span>' : ''}
          </button>
        `;
      })
    ].join('');

    const categoryOptionsHtml = [
      `
        <button
          type="button"
          role="menuitemradio"
          aria-checked="${!activeCatSlug ? 'true' : 'false'}"
          class="catalog-nav-option ${!activeCatSlug ? 'selected' : ''}"
          onclick="app.selectCatalogNavCategory('')"
        >
          <span class="catalog-nav-option-main">
            <span>${escapeHtml(t('nav_all_products'))}</span>
          </span>
          ${!activeCatSlug ? '<span aria-hidden="true">✓</span>' : ''}
        </button>
      `,
      ...CATEGORY_ORDER.map((slug) => {
        const label = getCategoryDisplay(slug);
        const isSel = activeCatSlug === slug;
        return `
          <button
            type="button"
            role="menuitemradio"
            aria-checked="${isSel ? 'true' : 'false'}"
            class="catalog-nav-option ${isSel ? 'selected' : ''}"
            onclick="app.selectCatalogNavCategory('${escapeHtml(slug)}')"
          >
            <span class="catalog-nav-option-main">
              <span>${escapeHtml(label)}</span>
            </span>
            ${isSel ? '<span aria-hidden="true">✓</span>' : ''}
          </button>
        `;
      })
    ].join('');

    slot.innerHTML = `
      <div class="catalog-top-nav" id="catalogTopNavBar">
        <a
          href="/"
          id="catalogNavHomeBtn"
          class="catalog-nav-btn"
          onclick="event.preventDefault(); app.navigateToHome();"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 10.5L12 3l9 7.5"></path>
            <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"></path>
          </svg>
          <span>${escapeHtml(t('nav_home'))}</span>
        </a>

        <div class="catalog-nav-dropdown">
          <button
            type="button"
            id="catalogNavCountryBtn"
            class="catalog-nav-btn ${activeCountrySlug ? 'is-filtered' : ''}"
            aria-haspopup="menu"
            aria-expanded="false"
            onclick="app.toggleCatalogNavDropdown('country', event)"
          >
            <span class="catalog-nav-btn-prefix">${escapeHtml(t('nav_shop_by_country'))}:</span>
            <span class="catalog-nav-btn-value">${selectedCountry.flagHtml}<span>${escapeHtml(selectedCountry.label)}</span></span>
            <span class="catalog-nav-caret" aria-hidden="true">▾</span>
          </button>
          <div id="catalogNavCountryMenu" class="catalog-nav-menu" role="menu" aria-label="${escapeHtml(t('nav_shop_by_country'))}">
            ${countryOptionsHtml}
          </div>
        </div>

        <div class="catalog-nav-dropdown">
          <button
            type="button"
            id="catalogNavCategoryBtn"
            class="catalog-nav-btn ${activeCatSlug ? 'is-filtered' : ''}"
            aria-haspopup="menu"
            aria-expanded="false"
            onclick="app.toggleCatalogNavDropdown('category', event)"
          >
            <span class="catalog-nav-btn-prefix">${escapeHtml(t('nav_categories'))}:</span>
            <span class="catalog-nav-btn-value"><span>${escapeHtml(selectedCategoryLabel)}</span></span>
            <span class="catalog-nav-caret" aria-hidden="true">▾</span>
          </button>
          <div id="catalogNavCategoryMenu" class="catalog-nav-menu" role="menu" aria-label="${escapeHtml(t('nav_categories'))}">
            ${categoryOptionsHtml}
          </div>
        </div>
      </div>
    `;
  },

  renderNavigation() {
    const mobileContainer = document.getElementById('mobileNavContainer');
    if (!mobileContainer) return;

    const activeDepts = state.navigation.filter((c) => c.slug !== 'shop-by-region');

    mobileContainer.innerHTML = `
      <div style="margin-bottom:16px;border-bottom:1px solid var(--dm-line);padding-bottom:14px;display:flex;flex-direction:column;gap:8px;">
        <button type="button" class="pill-control" style="justify-content:flex-start;" onclick="app.navigateToHome(); app.toggleMobileDrawer(false);">Home</button>
        <button type="button" class="pill-control" style="justify-content:flex-start;" onclick="app.openShopView(); app.toggleMobileDrawer(false);">Full Shop (/shop)</button>
        <button type="button" class="pill-control" style="justify-content:flex-start;" onclick="app.openTripBoxCollection(); app.toggleMobileDrawer(false);">Israeli Travellers Trip Box</button>
        <button type="button" class="pill-control" style="justify-content:flex-start;" onclick="app.handleAccountClick(); app.toggleMobileDrawer(false);">Account / Sign In</button>
      </div>
      <div style="margin-bottom:16px;border-bottom:1px solid var(--dm-line);padding-bottom:14px;">
        <div style="font-family:var(--dm-font-display);font-weight:800;font-size:0.86rem;letter-spacing:0.6px;text-transform:uppercase;color:var(--dm-muted);margin-bottom:10px;">Four Home Kitchens</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          ${KITCHEN_ORDER.map((slug) => {
      const k = KITCHEN_STOREFRONTS[slug];
      return `
              <button
                type="button"
                class="${k.tintClass}"
                style="min-height:48px;border-radius:16px;border:1px solid rgba(28,26,23,0.08);font-family:var(--dm-font-display);font-weight:800;font-size:0.95rem;cursor:pointer;padding:10px 12px;text-align:left;display:flex;align-items:center;gap:8px;"
                onclick="app.openRegionalPage('${escapeHtml(slug)}'); app.toggleMobileDrawer(false);"
              >
                <img src="${escapeHtml(REGION_FLAG_URLS[slug])}" alt="" class="region-btn-flag" />
                <span>${escapeHtml(k.name)}</span>
              </button>
            `;
    }).join('')}
        </div>
      </div>
      <div>
        <div style="font-family:var(--dm-font-display);font-weight:800;font-size:0.86rem;letter-spacing:0.6px;text-transform:uppercase;color:var(--dm-muted);margin-bottom:8px;">Shop Aisles</div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${activeDepts
        .map(
          (cat) => `
              <button
                type="button"
                style="min-height:44px;text-align:left;background:none;border:none;border-radius:12px;padding:8px 10px;font-weight:700;color:var(--dm-ink);cursor:pointer;"
                onclick="app.selectCategory('${escapeHtml(cat.slug)}'); app.toggleMobileDrawer(false);"
              >
                ${escapeHtml(getCategoryLabel(cat))}
              </button>
            `
        )
        .join('')}
        </div>
      </div>
    `;
  },

  scrollToSection(sectionId) {
    this.switchView('storefront', false);
    setTimeout(() => {
      const sectionEl = document.getElementById(sectionId);
      if (!sectionEl) return;
      const headerEl = document.querySelector('.site-header');
      const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 0;
      const targetTop = sectionEl.getBoundingClientRect().top + window.scrollY - headerHeight - 18;
      window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    }, 60);
  },

  // =========================================================================
  // HOMEPAGE SECTIONS: 4-KITCHEN PICKER + BACK IN STOCK THIS WEEK
  // =========================================================================
  renderHomepageSections() {
    this.renderKitchenPicker();
    this.renderNewArrivals();
  },

  renderKitchenPicker() {
    const grid = document.getElementById('kitchenPickerGrid');
    if (!grid) return;

    grid.innerHTML = KITCHEN_ORDER.map((slug) => {
      const k = KITCHEN_STOREFRONTS[slug];
      const shots = k.packshots.slice(0, 3);
      return `
        <article
          class="kitchen-card ${k.tintClass}"
          role="link"
          tabindex="0"
          onclick="app.openRegionalPage('${escapeHtml(k.slug)}')"
          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();app.openRegionalPage('${escapeHtml(k.slug)}');}"
        >
          <div>
            <span class="kitchen-badge-pill" style="color:${k.tintColor};">${escapeHtml(k.name)}</span>
            <h3 class="kitchen-card-title" lang="${escapeHtml(k.lang)}">${escapeHtml(k.cardHeadline)}</h3>
            <p class="kitchen-card-sub">${escapeHtml(k.cardSubcopy)}</p>
            <span class="kitchen-card-cta" lang="${escapeHtml(k.lang)}">${escapeHtml(k.cardCta)}</span>
          </div>
          <div class="kitchen-packshots-row" aria-hidden="true">
            ${shots
          .map(
            (src) => `
                <div class="kitchen-packshot-well">
                  <img src="${escapeHtml(src)}" alt="" loading="lazy" />
                </div>
              `
          )
          .join('')}
          </div>
        </article>
      `;
    }).join('');
  },

  renderProductCardHtml(p) {
    const isUnassigned = !p.region_slug || p.region_slug === 'unassigned' || !KITCHEN_STOREFRONTS[p.region_slug];
    const kitchenCfg = isUnassigned ? null : KITCHEN_STOREFRONTS[p.region_slug];
    const reg = isUnassigned ? null : state.regions.find((r) => r.slug === p.region_slug);
    const countryName = isUnassigned ? (p.raw_country || 'Imported') : reg ? getRegionLabel(reg) : kitchenCfg.name;
    const badgeClass = kitchenCfg ? kitchenCfg.badgeTintClass : '';
    const isHeBadge = state.lang === 'he' && Boolean(reg?.name_he);
    const inCartItem = (state.cart.items || []).find(
      (ci) => String(ci.product_id) === String(p.id) && ci.variant_code === 'single'
    );
    const localizedTitle = getProductLocalizedTitle(p);
    const isHeTitle = state.lang === 'he' && Boolean(p.title_he);
    const hasGenuineDiscount = p.compare_at_price_ils && Number(p.compare_at_price_ils) > Number(p.price_ils);
    const sizeBadge = String(p.volume_weight || '').trim();
    const imgUrl = p.primary_image_url || PLACEHOLDER_PRODUCT_IMG;
    const barcodeText = String(p.barcode || p.barcode_ean || '').trim();

    return `
      <article class="product-card" data-product-id="${escapeHtml(String(p.id))}">
        <div class="product-card-media" onclick="app.openPdpModal('${escapeHtml(p.slug)}')">
          <span class="country-pill-badge ${escapeHtml(badgeClass)}" lang="${isHeBadge ? 'he' : 'en'}" dir="${isHeBadge ? 'rtl' : 'ltr'}">${escapeHtml(countryName)}</span>
          ${hasGenuineDiscount
        ? `<span class="badge-sale" lang="en" dir="ltr">SAVE ${p.discount_percent}%</span>`
        : ''
      }
          <img
            src="${escapeHtml(imgUrl)}"
            alt="${escapeHtml(localizedTitle)}"
            loading="lazy"
            decoding="async"
            onerror="this.onerror=null;this.src='${PLACEHOLDER_PRODUCT_IMG}';"
          />
        </div>
        ${barcodeText
        ? `<div class="product-card-barcode" lang="en" dir="ltr" style="font-size:12px;color:var(--dm-muted);margin:6px 0 2px;font-weight:600;">Barcode: ${escapeHtml(barcodeText)}</div>`
        : ''
      }

        <div class="product-card-body">
          <div class="product-meta-top" lang="en" dir="ltr">
            <span>${escapeHtml(p.vendor_brand || '')}</span>
            <span>${escapeHtml(sizeBadge)}</span>
          </div>
          <h3 class="product-title" lang="${isHeTitle ? 'he' : 'en'}" dir="${isHeTitle ? 'rtl' : 'ltr'}" onclick="app.openPdpModal('${escapeHtml(p.slug)}')">${escapeHtml(localizedTitle)}</h3>

          <div class="product-card-footer">
            <div lang="en" dir="ltr">
              <div>
                <span class="price-current">₪${Number(p.price_ils).toFixed(2)}</span>
                ${hasGenuineDiscount
        ? `<span class="price-compare">₪${Number(p.compare_at_price_ils).toFixed(2)}</span>`
        : ''
      }
              </div>
              ${p.price_per_100_ils
        ? `<div class="price-unit">₪${Number(p.price_per_100_ils).toFixed(2)} / ${escapeHtml(p.unit_measure_type || '100g')}</div>`
        : ''
      }
            </div>

            ${inCartItem
        ? `
                  <div class="inline-qty-stepper" onclick="event.stopPropagation()">
                    <button type="button" class="qty-step-btn" onclick="app.updateCartItemQuantity('${escapeHtml(inCartItem.cart_item_id)}', ${inCartItem.quantity - 1})" aria-label="Decrease quantity">−</button>
                    <span>${inCartItem.quantity}</span>
                    <button type="button" class="qty-step-btn" onclick="app.updateCartItemQuantity('${escapeHtml(inCartItem.cart_item_id)}', ${inCartItem.quantity + 1})" aria-label="Increase quantity">+</button>
                  </div>
                `
        : `
                  <button
                    type="button"
                    class="add-circle-btn"
                    onclick="event.stopPropagation(); app.addToCart('${escapeHtml(String(p.id))}', 'single', 1)"
                    aria-label="${escapeHtml(t('add_to_basket'))}: ${escapeHtml(localizedTitle)}"
                    title="${escapeHtml(t('add_to_basket'))}"
                  >+</button>
                `
      }
          </div>
        </div>
      </article>
    `;
  },

  async loadBackInStockPublic() {
    try {
      const res = await apiFetch('/api/back-in-stock');
      state.backInStockProducts = Array.isArray(res?.items) ? res.items : [];
      state.backInStockLoaded = true;
    } catch {
      state.backInStockProducts = [];
      state.backInStockLoaded = true;
    }
  },

  renderNewArrivals() {
    const section = document.getElementById('backInStockSection');
    const grid = document.getElementById('newArrivalsGrid');
    if (!grid) return;

    // Synchronize dynamically with live catalogue stock & pricing; strictly hide out-of-stock items
    const assigned = Array.isArray(state.backInStockProducts) ? state.backInStockProducts : [];
    const liveById = new Map((state.allProducts || []).map((p) => [String(p.id), p]));
    const eligible = [];
    for (const item of assigned) {
      const liveProd = liveById.get(String(item.id)) || item;
      if (!liveProd || liveProd.status === 'archived') continue;
      if (Number(liveProd.stock_quantity || 0) <= 0) continue;
      eligible.push(liveProd);
    }

    // Section 13: Hide landing page section completely if no eligible products are assigned
    if (eligible.length === 0) {
      if (section) section.style.display = 'none';
      grid.innerHTML = '';
      return;
    }

    if (section) section.style.display = '';
    grid.setAttribute('dir', state.lang === 'he' ? 'rtl' : 'ltr');
    grid.innerHTML = eligible.map((p) => this.renderProductCardHtml(p, 'new')).join('');
    this.updateBackInStockCarouselArrows();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => this.updateBackInStockCarouselArrows());
    }
    setTimeout(() => this.updateBackInStockCarouselArrows(), 180);
  },

  scrollBackInStockCarousel(direction) {
    const track = document.getElementById('newArrivalsGrid');
    if (!track) return;
    const firstCard = track.querySelector('.product-card');
    const cardStep = firstCard ? Math.ceil(firstCard.getBoundingClientRect().width + 16) : 280;
    const visibleStep = Math.max(cardStep, Math.floor(track.clientWidth * 0.8));
    const delta = direction === 'left' ? -visibleStep : visibleStep;
    track.scrollBy({ left: delta, behavior: 'smooth' });
    setTimeout(() => this.updateBackInStockCarouselArrows(), 360);
  },

  updateBackInStockCarouselArrows() {
    const track = document.getElementById('newArrivalsGrid');
    const prevBtn = document.getElementById('bisCarouselPrevBtn');
    const nextBtn = document.getElementById('bisCarouselNextBtn');
    if (!track || !prevBtn || !nextBtn) return;

    const cards = track.querySelectorAll('.product-card');
    if (cards.length === 0) {
      prevBtn.classList.add('is-hidden');
      nextBtn.classList.add('is-hidden');
      return;
    }

    // Use physical bounding rects so LTR and RTL behave identically across all browsers
    const trackRect = track.getBoundingClientRect();
    const firstRect = cards[0].getBoundingClientRect();
    const lastRect = cards[cards.length - 1].getBoundingClientRect();
    const minLeft = Math.min(firstRect.left, lastRect.left);
    const maxRight = Math.max(firstRect.right, lastRect.right);

    const fitsAll = track.scrollWidth <= track.clientWidth + 2 || (maxRight - minLeft) <= trackRect.width + 2;
    if (fitsAll) {
      prevBtn.classList.add('is-hidden');
      nextBtn.classList.add('is-hidden');
      return;
    }

    const canScrollLeft = minLeft < trackRect.left - 2;
    const canScrollRight = maxRight > trackRect.right + 2;

    prevBtn.classList.toggle('is-hidden', !canScrollLeft);
    prevBtn.disabled = !canScrollLeft;
    nextBtn.classList.toggle('is-hidden', !canScrollRight);
    nextBtn.disabled = !canScrollRight;
  },

  // =========================================================================
  // WISHLIST & PROMO FLOW HANDLERS
  // =========================================================================
  toggleWishlist(productId) {
    const idx = state.wishlist.indexOf(productId);
    if (idx >= 0) {
      state.wishlist.splice(idx, 1);
      showToast('Removed from saved items.');
    } else {
      state.wishlist.push(productId);
      showToast('Saved to your list.');
    }
    localStorage.setItem('dinu_wishlist', JSON.stringify(state.wishlist));
    this.updateHeaderState();
    this.renderHomepageSections();
    this.renderProductGrid();
    if (state.activeRegionPage) {
      this.renderRegionalPageProducts();
    }
  },

  openShopView({ pushUrl = true, category = undefined, scrollToTop = true } = {}) {
    state.activeRegionPage = null;
    state.filters.tripBox = false;
    state.filters.region = '';
    if (category !== undefined) {
      state.filters.category = String(category || '');
      state.filters.subcategory = '';
    }
    this.switchView('shop', scrollToTop, pushUrl);
    this.loadProducts();
  },

  openTripBoxCollection() {
    this.resetAllFilters(false);
    state.filters.tripBox = true;
    this.switchView('shop', true);
    this.loadProducts();
  },

  openGiftBoxFlow(kitchenSlug) {
    const k = kitchenSlug && KITCHEN_STOREFRONTS[kitchenSlug] ? KITCHEN_STOREFRONTS[kitchenSlug] : null;
    const title = k ? k.giftBand.title : 'Send a Dinu Gift & Care Box';
    const desc = k
      ? k.giftBand.copy
      : 'Pack snacks and pantry favourites from all four kitchens with a free handwritten note — delivered to any door or pickup locker in Israel.';
    const waHref = k
      ? getWhatsAppUrl(k.slug, k.giftBand.whatsappText)
      : getWhatsAppUrl('en', "Hi Dinu, I'd like to send a Gift Box with a handwritten note in Israel:");

    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) return;

    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.closeGenericModal()" aria-label="Close modal">×</button>
      <div style="padding-right:42px;">
        <div style="font-size:13px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;color:var(--dm-chili);margin-bottom:8px;">
          GIFT &amp; CARE PACKAGES · ISRAEL DELIVERY
        </div>
        <h3 style="font-size:1.85rem;margin:0 0 10px;">${escapeHtml(title)}</h3>
        <p style="color:var(--dm-text-2);margin:0 0 20px;">${escapeHtml(desc)}</p>
        <div style="background:var(--dm-cream);border:1px solid var(--dm-line);border-radius:20px;padding:18px;margin-bottom:22px;font-size:0.95rem;">
          <strong>How it works:</strong>
          <ol style="margin:8px 0 0;padding-left:20px;color:var(--dm-text-2);line-height:1.6;">
            <li>Pick snacks, sweets, noodles or tea in your basket — or message us your budget (from ₪95) on WhatsApp.</li>
            <li>Enter your friend's Israeli address and write your personal note in "Delivery Instructions" at checkout.</li>
            <li>Order by ${escapeHtml(getSupportDetails().cutoff)} and we deliver it tomorrow with no price tag inside.</li>
          </ol>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;">
          <button type="button" class="btn-primary btn-cta-lg" onclick="app.closeGenericModal(); app.openShopView();">
            Build box in shop →
          </button>
          <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp btn-cta-lg">
            Order gift box on WhatsApp
          </a>
        </div>
      </div>
    `;
    bd.style.display = 'flex';
  },

  // =========================================================================
  // KITCHEN STOREFRONTS (/ph, /th, /in, /lk) — ONE DATA-DRIVEN TEMPLATE
  // =========================================================================
  openRegionalPage(regionSlug, pushUrl = true, categorySlug = '') {
    const normalized = KITCHEN_STOREFRONTS[regionSlug] ? regionSlug : 'philippines';
    state.activeRegionPage = normalized;
    state.activeRegionalPage = normalized;
    state.regionPage = 1;
    state.regionPageFilters = {
      region: normalized,
      category: String(categorySlug || ''),
      subcategory: '',
      vendor: '',
      size: '',
      dietary: '',
      maxPrice: 99999,
      sort: 'featured'
    };

    // Preserve the user's selected global language — never force-override it when opening a kitchen page
    this.updateLanguagePillUi();

    this.switchView('region', true, pushUrl);
    this.renderRegionalPage();
  },

  scrollToRegionCatalog() {
    const sectionEl = document.getElementById('regionCatalogSection');
    if (!sectionEl) return;
    const headerEl = document.querySelector('.site-header');
    const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 0;
    const targetTop = sectionEl.getBoundingClientRect().top + window.scrollY - headerHeight - 18;
    window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  },

  renderRegionalPage() {
    const container = document.getElementById('view-region');
    if (!container) return;
    const slug = state.activeRegionPage || 'philippines';
    const k = KITCHEN_STOREFRONTS[slug] || KITCHEN_STOREFRONTS.philippines;

    if (typeof state.regionPageFilters.region === 'undefined') {
      state.regionPageFilters.region = slug;
    }

    const activeLang = normalizeLanguageCode(state.lang);
    const activeDir = SUPPORTED_LANGUAGES[activeLang]?.dir || 'ltr';
    const heroTitle = k.heroTitle[activeLang] || k.heroTitle.en || k.heroTitle[k.lang];
    const shopLabel = k.shopBtnLabel[activeLang] || k.shopBtnLabel.en;
    const waLabel = k.whatsappBtnLabel[activeLang] || k.whatsappBtnLabel.en;
    const waKitchenUrl = getWhatsAppUrl(k.slug);
    const waGiftUrl = getWhatsAppUrl(k.slug, k.giftBand.whatsappText);

    const departments = state.navigation.filter((c) => c.slug !== 'shop-by-region');
    const selectedCat = state.regionPageFilters.category || '';
    const foundCat = state.navigation.find((c) => c.slug === selectedCat);
    const subcats = foundCat && !foundCat.slug.includes('region') ? foundCat.subcategories : [];
    const selectedReg = state.regionPageFilters.region;
    const maxPriceVal = Number(state.regionPageFilters.maxPrice || 150);

    const indiaBannerHtml =
      slug === 'india'
        ? `
      <section class="india-secondary-banner region-secondary-banner" dir="ltr" aria-label="Desh Ka Swaad — Premium Packaged Indian Foods">
        <img
          src="/images/banners/India-Banner.jpeg?v=20261125ban1"
          alt="Desh Ka Swaad — Premium Packaged Indian Foods"
          class="region-banner-full-img"
          loading="eager"
        />
      </section>
    `
        : '';

    const phBannerHtml =
      slug === 'philippines'
        ? `
      <section class="ph-secondary-banner region-secondary-banner" dir="ltr" aria-label="Lasang Pinoy — Premium Packaged Filipino Foods">
        <img
          src="/images/banners/Philippine-Banner.jpeg?v=20261125ban1"
          alt="Lasang Pinoy — Premium Packaged Filipino Foods"
          class="region-banner-full-img"
          loading="eager"
        />
      </section>
    `
        : '';

    const lkBannerHtml =
      slug === 'sri-lanka'
        ? `
      <section class="lk-secondary-banner region-secondary-banner" dir="ltr" aria-label="Lanka Swaadaya — Premium Packaged Sri Lankan Foods">
        <img
          src="/images/banners/Sri-Lanka-Banner.jpeg?v=20261125ban1"
          alt="Lanka Swaadaya — Premium Packaged Sri Lankan Foods"
          class="region-banner-full-img"
          loading="eager"
        />
      </section>
    `
        : '';

    const thBannerHtml =
      slug === 'thailand'
        ? `
      <section class="th-secondary-banner region-secondary-banner" dir="ltr" aria-label="Premium Packaged Thai Foods">
        <img
          src="/images/banners/Thailand-Banner.jpeg?v=20261125ban1"
          alt="Premium Packaged Thai Foods"
          class="region-banner-full-img"
          loading="eager"
        />
      </section>
    `
        : '';

    const topBannerSlot = document.getElementById('regionTopBannerSlot');
    if (topBannerSlot) {
      topBannerSlot.innerHTML = `${indiaBannerHtml}${phBannerHtml}${lkBannerHtml}${thBannerHtml}`;
      topBannerSlot.style.display = 'block';
    }

    container.innerHTML = `
      <!-- Regional Product Catalogue -->
      <section id="regionCatalogSection" aria-label="${escapeHtml(k.name)} Product Catalogue">
        <div class="catalog-layout">
          <section aria-label="Product Catalogue Results">
            <div class="catalog-toolbar">
              <div>
                <strong id="regActiveCatalogHeading" class="catalog-active-heading">All Products</strong>
                <span id="regCatalogCountBadge" class="catalog-count-meta"></span>
              </div>
              <div style="display:flex;align-items:center;gap:10px;">
                <label for="regSortOrderSelect" style="font-size:14px;font-weight:600;">${escapeHtml(t('sort_by_label'))}</label>
                <select id="regSortOrderSelect" class="select-control" onchange="state.regionPageFilters.sort=this.value; app.loadRegionalCatalogProducts();">
                  <option value="featured" ${state.regionPageFilters.sort === 'featured' ? 'selected' : ''}>Most Popular</option>
                  <option value="price-asc" ${state.regionPageFilters.sort === 'price-asc' ? 'selected' : ''}>Price: Low to High (₪)</option>
                  <option value="price-desc" ${state.regionPageFilters.sort === 'price-desc' ? 'selected' : ''}>Price: High to Low (₪)</option>
                  <option value="newest" ${state.regionPageFilters.sort === 'newest' ? 'selected' : ''}>Back in Stock / Newest</option>
                  <option value="title-asc" ${state.regionPageFilters.sort === 'title-asc' ? 'selected' : ''}>Alphabetical (A–Z)</option>
                </select>
              </div>
            </div>

            <div id="regProductGridContainer" class="product-grid catalog-product-grid"></div>
          </section>
        </div>
      </section>
    `;

    this.renderRegionalCatalogStrip();
    this.renderCategoryPillsBars();
    this.loadRegionalCatalogProducts();
    this.syncHeaderHeight();
  },

  renderCategoryPillsBars() {
    const departments = state.navigation.filter((c) => c.slug !== 'shop-by-region');

    const shopCatContainer = document.getElementById('shopCategoryPillsContainer');
    if (shopCatContainer) {
      const activeShopCat = state.filters.category || '';
      const allShopBtn = `
        <button
          type="button"
          class="category-filter-pill ${!activeShopCat ? 'active' : ''}"
          onclick="app.selectShopCategoryPill('')"
        >
          ${escapeHtml(t('all_categories_pill'))}
        </button>
      `;
      const shopBtns = departments
        .map(
          (cat) => `
          <button
            type="button"
            class="category-filter-pill ${activeShopCat === cat.slug ? 'active' : ''}"
            onclick="app.selectShopCategoryPill('${escapeHtml(cat.slug)}')"
          >
            ${escapeHtml(getCategoryLabel(cat))}
          </button>
        `
        )
        .join('');
      shopCatContainer.innerHTML = allShopBtn + shopBtns;
    }

    const regCatContainer = document.getElementById('regCategoryPillsContainer');
    if (regCatContainer) {
      const activeRegCat = state.regionPageFilters.category || '';
      const allRegBtn = `
        <button
          type="button"
          class="category-filter-pill ${!activeRegCat ? 'active' : ''}"
          onclick="app.selectRegionalCategoryPill('')"
        >
          ${escapeHtml(t('all_categories_pill'))}
        </button>
      `;
      const regBtns = departments
        .map(
          (cat) => `
          <button
            type="button"
            class="category-filter-pill ${activeRegCat === cat.slug ? 'active' : ''}"
            onclick="app.selectRegionalCategoryPill('${escapeHtml(cat.slug)}')"
          >
            ${escapeHtml(getCategoryLabel(cat))}
          </button>
        `
        )
        .join('');
      regCatContainer.innerHTML = allRegBtn + regBtns;
    }
  },

  selectShopCategoryPill(catSlug) {
    state.filters.tripBox = false;
    state.filters.category = catSlug && state.filters.category === catSlug ? '' : catSlug;
    state.filters.subcategory = '';
    this.renderCategoryPillsBars();
    this.loadProducts();
  },

  selectRegionalCategoryPill(catSlug) {
    state.regionPageFilters.category = catSlug && state.regionPageFilters.category === catSlug ? '' : catSlug;
    state.regionPageFilters.subcategory = '';
    this.renderCategoryPillsBars();
    this.loadRegionalCatalogProducts();
  },

  renderRegionalCatalogStrip() {
    const container = document.getElementById('regRegionPillsContainer');
    if (!container) return;
    const activeReg = state.regionPageFilters.region;
    const allPill = `
      <button type="button" class="region-pill ${!activeReg ? 'active' : ''}" onclick="app.selectRegionalCatalogRegion('')">
        ${escapeHtml(t('all_4_regions'))}
      </button>
    `;
    const pills = KITCHEN_ORDER.map((slug) => {
      const reg = state.regions.find((r) => r.slug === slug) || { slug, name: KITCHEN_STOREFRONTS[slug].name };
      return `
        <button
          type="button"
          data-kitchen="${escapeHtml(slug)}"
          class="region-pill ${activeReg === slug ? 'active' : ''}"
          onclick="app.selectRegionalCatalogRegion('${escapeHtml(slug)}')"
        >
          <img src="${escapeHtml(REGION_FLAG_URLS[slug])}" alt="" class="region-btn-flag" />
          <span>${escapeHtml(getRegionLabel(reg))}</span>
        </button>
      `;
    }).join('');
    container.innerHTML = allPill + pills;
  },

  selectRegionalCatalogRegion(regionSlug) {
    state.regionPageFilters.region = regionSlug;
    const regSelect = document.getElementById('regFilterRegionSelect');
    if (regSelect) regSelect.value = regionSlug;
    this.renderRegionalCatalogStrip();
    this.loadRegionalCatalogProducts();
  },

  onRegionalDepartmentChange(catSlug) {
    state.regionPageFilters.category = catSlug;
    state.regionPageFilters.subcategory = '';
    const subSelect = document.getElementById('regFilterSubcategorySelect');
    if (subSelect) {
      const found = state.navigation.find((c) => c.slug === catSlug);
      const subs = found && !found.slug.includes('region') ? found.subcategories : [];
      subSelect.innerHTML =
        `<option value="">All Subcategories</option>` +
        subs.map((s) => `<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name)}</option>`).join('');
    }
    this.applyRegionalCatalogFilters();
  },

  resetRegionalCatalogFilters(reload = true) {
    const defaultRegion = state.activeRegionPage || 'philippines';
    state.regionPage = 1;
    state.regionPageFilters = {
      region: defaultRegion,
      category: '',
      subcategory: '',
      vendor: '',
      size: '',
      dietary: '',
      maxPrice: 99999,
      sort: 'featured'
    };
    if (document.getElementById('regFilterRegionSelect')) document.getElementById('regFilterRegionSelect').value = defaultRegion;
    if (document.getElementById('regFilterCategorySelect')) document.getElementById('regFilterCategorySelect').value = '';
    if (document.getElementById('regFilterSubcategorySelect')) {
      document.getElementById('regFilterSubcategorySelect').innerHTML = '<option value="">All Subcategories</option>';
    }
    if (document.getElementById('regFilterSizeSelect')) document.getElementById('regFilterSizeSelect').value = '';
    if (document.getElementById('regFilterDietarySelect')) document.getElementById('regFilterDietarySelect').value = '';
    if (document.getElementById('regFilterVendorSelect')) document.getElementById('regFilterVendorSelect').value = '';
    if (document.getElementById('regFilterMaxPriceRange')) document.getElementById('regFilterMaxPriceRange').value = '99999';
    if (document.getElementById('regMaxPriceLabel')) document.getElementById('regMaxPriceLabel').textContent = '₪99999';
    if (document.getElementById('regSortOrderSelect')) document.getElementById('regSortOrderSelect').value = 'featured';

    this.renderRegionalCatalogStrip();
    if (reload) this.loadRegionalCatalogProducts();
  },

  applyRegionalCatalogFilters() {
    const regSelect = document.getElementById('regFilterRegionSelect');
    state.regionPage = 1;
    state.regionPageFilters.region = regSelect ? regSelect.value : (state.regionPageFilters.region ?? '');
    state.regionPageFilters.category = document.getElementById('regFilterCategorySelect')?.value || '';
    state.regionPageFilters.subcategory = document.getElementById('regFilterSubcategorySelect')?.value || '';
    state.regionPageFilters.size = document.getElementById('regFilterSizeSelect')?.value || '';
    state.regionPageFilters.dietary = document.getElementById('regFilterDietarySelect')?.value || '';
    state.regionPageFilters.vendor = document.getElementById('regFilterVendorSelect')?.value || '';
    state.regionPageFilters.maxPrice = Number(document.getElementById('regFilterMaxPriceRange')?.value || 99999);
    state.regionPageFilters.sort = document.getElementById('regSortOrderSelect')?.value || 'featured';
    this.renderRegionalCatalogStrip();
    this.loadRegionalCatalogProducts();
  },

  async loadRegionalCatalogProducts({ append = false, refresh = false } = {}) {
    const f = state.regionPageFilters;
    const grid = document.getElementById('regProductGridContainer');
    if (!append) {
      state.regionPage = 1;
      if (grid && !refresh) grid.innerHTML = renderSkeletonCardsHtml(4);
    }
    state.isLoadingRegionProducts = true;

    const params = new URLSearchParams();
    if (f.category) params.set('category', f.category);
    if (f.subcategory) params.set('subcategory', f.subcategory);
    if (f.region) params.set('region', f.region);
    if (f.vendor) params.set('vendor', f.vendor);
    if (f.size) params.set('size', f.size);
    if (f.dietary) params.set('dietary', f.dietary);
    params.set('maxPrice', String(f.maxPrice || 99999));
    params.set('sort', f.sort || 'featured');
    params.set('page', String(state.regionPage));
    params.set('limit', '24');
    if (refresh) params.set('refresh', '1');

    const data = await apiFetch(`/api/products?${params.toString()}`);
    state.isLoadingRegionProducts = false;
    state.catalogueError = data.catalogue_error || null;
    const prods = data.products || [];
    state.regionProducts = append ? [...state.regionProducts, ...prods] : prods;
    state.regionHasMore = Boolean(data.has_more);
    state.regionTotal = Number(data.total ?? state.regionProducts.length);

    this.renderRegionalPageProducts();
  },

  loadMoreRegionalProducts() {
    if (state.isLoadingRegionProducts || !state.regionHasMore) return;
    state.regionPage += 1;
    this.loadRegionalCatalogProducts({ append: true });
  },

  renderRegionalPageProducts() {
    const grid = document.getElementById('regProductGridContainer');
    const heading = document.getElementById('regActiveCatalogHeading');
    const countBadge = document.getElementById('regCatalogCountBadge');
    if (!grid) return;

    const f = state.regionPageFilters;
    const parts = [];
    if (f.category) {
      const cat = state.navigation.find((c) => c.slug === f.category);
      if (cat) parts.push(getCategoryLabel(cat));
    }
    if (f.subcategory) parts.push(f.subcategory.replace(/-/g, ' '));
    if (f.region) {
      const reg = state.regions.find((r) => r.slug === f.region) || {
        slug: f.region,
        name: KITCHEN_STOREFRONTS[f.region]?.name || f.region
      };
      parts.push(getRegionLabel(reg));
    }
    if (f.dietary) parts.push(f.dietary);
    if (f.size) parts.push(`Size: ${f.size}`);

    const list = state.regionProducts || [];
    const totalCount = state.regionTotal || list.length;
    if (heading) heading.textContent = parts.length > 0 ? parts.join(' · ') : t('all_products_heading');
    if (countBadge) countBadge.textContent = `(${totalCount} items)`;

    if (state.catalogueError && list.length === 0) {
      grid.innerHTML = `
        <div class="catalogue-error-banner">
          <h3 style="margin:0 0 8px;">Unable to load kitchen catalogue</h3>
          <p style="margin:0 0 14px;color:var(--dm-text-2);">${escapeHtml(state.catalogueError)}</p>
          <button type="button" class="pill-control" onclick="app.loadRegionalCatalogProducts({ refresh: true })">Retry</button>
        </div>
      `;
      return;
    }

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="catalog-empty-state">
          <h3>No matching items in this category</h3>
          <p class="catalog-empty-copy">Select another category above or message us on WhatsApp if you're looking for a specific brand.</p>
          <div class="catalog-empty-actions">
            <a href="${escapeHtml(getWhatsAppUrl(f.region || state.activeRegionPage))}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp">Ask on WhatsApp</a>
          </div>
        </div>
      `;
      return;
    }

    const loadMoreHtml = state.regionHasMore
      ? `<div class="catalogue-load-more-row">
           <button type="button" class="pill-control btn-cta-secondary" onclick="app.loadMoreRegionalProducts()">Load more products (${list.length} of ${totalCount})</button>
         </div>`
      : '';

    grid.innerHTML = list.map((p) => this.renderProductCardHtml(p, 'regcat')).join('') + loadMoreHtml;
  },

  renderRegionStrip() {
    const container = document.getElementById('regionPillsContainer');
    if (!container) return;
    const allPill = `
      <button type="button" class="region-pill ${!state.filters.region && !state.filters.tripBox ? 'active' : ''}" onclick="app.selectRegion('')">
        ${escapeHtml(t('all_4_regions'))}
      </button>
    `;
    const pills = KITCHEN_ORDER.map((slug) => {
      const reg = state.regions.find((r) => r.slug === slug) || { slug, name: KITCHEN_STOREFRONTS[slug].name };
      return `
        <button
          type="button"
          data-kitchen="${escapeHtml(slug)}"
          class="region-pill ${state.filters.region === slug ? 'active' : ''}"
          onclick="app.selectRegion('${escapeHtml(slug)}')"
        >
          <img src="${escapeHtml(REGION_FLAG_URLS[slug])}" alt="" class="region-btn-flag" />
          <span>${escapeHtml(getRegionLabel(reg))}</span>
        </button>
      `;
    }).join('');
    container.innerHTML = allPill + pills;
  },

  populateFilterDropdowns() {
    this.renderCategoryPillsBars();
    const catSelect = document.getElementById('filterCategorySelect');
    if (!catSelect) return;
    const departments = state.navigation.filter((c) => c.slug !== 'shop-by-region');
    catSelect.innerHTML =
      `<option value="">All Categories</option>` +
      departments.map((d) => `<option value="${escapeHtml(d.slug)}">${escapeHtml(getCategoryLabel(d))}</option>`).join('');
  },

  onDepartmentSelectChange(catSlug) {
    state.filters.tripBox = false;
    state.filters.category = catSlug;
    state.filters.subcategory = '';
    const subSelect = document.getElementById('filterSubcategorySelect');
    if (subSelect) {
      const found = state.navigation.find((c) => c.slug === catSlug);
      const subs = found && !found.slug.includes('region') ? found.subcategories : [];
      subSelect.innerHTML =
        `<option value="">All Subcategories</option>` +
        subs.map((s) => `<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name)}</option>`).join('');
    }
    this.applyCatalogFilters();
  },

  selectCategory(catSlug) {
    state.filters.tripBox = false;
    this.switchView('shop', true);
    if (catSlug === 'shop-by-region') {
      state.filters.category = '';
      state.filters.subcategory = '';
    } else {
      state.filters.category = catSlug;
      state.filters.subcategory = '';
    }
    const catSelect = document.getElementById('filterCategorySelect');
    if (catSelect) catSelect.value = state.filters.category;
    this.onDepartmentSelectChange(state.filters.category);
  },

  selectSubcategory(catSlug, subSlug) {
    state.filters.tripBox = false;
    this.switchView('shop', true);
    state.filters.category = catSlug;
    state.filters.subcategory = subSlug;
    const catSelect = document.getElementById('filterCategorySelect');
    if (catSelect) catSelect.value = catSlug;
    this.onDepartmentSelectChange(catSlug);
    const subSelect = document.getElementById('filterSubcategorySelect');
    if (subSelect) subSelect.value = subSlug;
    this.applyCatalogFilters();
  },

  selectRegion(regionSlug, switchToShop = false) {
    state.filters.tripBox = false;
    if (switchToShop || state.currentView !== 'shop') {
      this.switchView('shop', true);
    }
    state.filters.region = regionSlug;
    const regSelect = document.getElementById('filterRegionSelect');
    if (regSelect) regSelect.value = regionSlug;
    this.renderRegionStrip();
    this.loadProducts();
  },

  filterByAuthenticInventory() {
    this.resetAllFilters(false);
    state.filters.authenticOnly = true;
    this.switchView('shop', true);
    this.loadProducts();
  },

  filterByOnSale() {
    this.resetAllFilters(false);
    state.filters.onSale = true;
    this.switchView('shop', true);
    this.loadProducts();
  },

  resetAllFilters(reload = true) {
    state.shopPage = 1;
    state.filters = {
      category: '',
      subcategory: '',
      region: '',
      tripBox: false,
      q: '',
      vendor: '',
      size: '',
      dietary: '',
      inStock: false,
      onSale: false,
      authenticOnly: false,
      maxPrice: 99999,
      sort: 'featured'
    };
    if (document.getElementById('filterRegionSelect')) document.getElementById('filterRegionSelect').value = '';
    if (document.getElementById('filterCategorySelect')) document.getElementById('filterCategorySelect').value = '';
    if (document.getElementById('filterSubcategorySelect')) {
      document.getElementById('filterSubcategorySelect').innerHTML = '<option value="">All Subcategories</option>';
    }
    if (document.getElementById('filterSizeSelect')) document.getElementById('filterSizeSelect').value = '';
    if (document.getElementById('filterDietarySelect')) document.getElementById('filterDietarySelect').value = '';
    if (document.getElementById('filterVendorSelect')) document.getElementById('filterVendorSelect').value = '';
    if (document.getElementById('filterMaxPriceRange')) document.getElementById('filterMaxPriceRange').value = '99999';
    if (document.getElementById('maxPriceLabel')) document.getElementById('maxPriceLabel').textContent = '₪99999';
    if (document.getElementById('sortOrderSelect')) document.getElementById('sortOrderSelect').value = 'featured';
    if (document.getElementById('globalSearchInput')) document.getElementById('globalSearchInput').value = '';
    if (document.getElementById('mobileSearchInput')) document.getElementById('mobileSearchInput').value = '';

    this.renderRegionStrip();
    this.renderNavigation();
    if (reload) this.loadProducts();
  },

  applyCatalogFilters() {
    state.shopPage = 1;
    state.filters.tripBox = false;
    const regSelect = document.getElementById('filterRegionSelect');
    state.filters.region = regSelect ? regSelect.value : (state.filters.region || '');
    state.filters.category = document.getElementById('filterCategorySelect')?.value || '';
    state.filters.subcategory = document.getElementById('filterSubcategorySelect')?.value || '';
    state.filters.size = document.getElementById('filterSizeSelect')?.value || '';
    state.filters.dietary = document.getElementById('filterDietarySelect')?.value || '';
    state.filters.vendor = document.getElementById('filterVendorSelect')?.value || '';
    state.filters.maxPrice = Number(document.getElementById('filterMaxPriceRange')?.value || 99999);
    state.filters.sort = document.getElementById('sortOrderSelect')?.value || 'featured';
    this.renderRegionStrip();
    this.renderNavigation();
    this.loadProducts();
  },

  async loadProducts({ append = false, refresh = false } = {}) {
    const grid = document.getElementById('productGridContainer');
    if (!append) {
      state.shopPage = 1;
      if (grid && !refresh && state.currentView === 'shop') {
        grid.innerHTML = renderSkeletonCardsHtml(8);
      }
    }
    state.isLoadingProducts = true;

    const params = new URLSearchParams();
    if (state.filters.category) params.set('category', state.filters.category);
    if (state.filters.subcategory) params.set('subcategory', state.filters.subcategory);
    if (state.filters.region) params.set('region', state.filters.region);
    if (state.filters.q) params.set('q', state.filters.q);
    if (state.filters.vendor) params.set('vendor', state.filters.vendor);
    if (state.filters.size) params.set('size', state.filters.size);
    if (state.filters.dietary) params.set('dietary', state.filters.dietary);
    if (state.filters.inStock) params.set('inStock', 'true');
    if (state.filters.onSale) params.set('onSale', 'true');
    if (state.filters.authenticOnly) params.set('authenticOnly', 'true');
    params.set('maxPrice', String(state.filters.maxPrice || 99999));
    params.set('sort', state.filters.sort);
    params.set('page', String(state.shopPage));
    params.set('limit', '24');
    if (refresh) params.set('refresh', '1');

    const data = await apiFetch(`/api/products?${params.toString()}`);
    state.isLoadingProducts = false;
    state.catalogueError = data.catalogue_error || null;
    let prods = data.products || [];
    if (state.filters.tripBox) {
      prods = prods.filter((p) => p.region_slug === 'india' || p.region_slug === 'thailand');
    }
    state.products = append ? [...state.products, ...prods] : prods;
    state.shopHasMore = Boolean(data.has_more) && !state.filters.tripBox;
    state.shopTotal = state.filters.tripBox ? state.products.length : Number(data.total ?? state.products.length);

    this.renderProductGrid();
  },

  loadMoreShopProducts() {
    if (state.isLoadingProducts || !state.shopHasMore) return;
    state.shopPage += 1;
    this.loadProducts({ append: true });
  },

  renderProductGrid() {
    const grid = document.getElementById('productGridContainer');
    const heading = document.getElementById('activeCatalogHeading');
    const countBadge = document.getElementById('catalogCountBadge');
    if (!grid) return;

    const parts = [];
    if (state.filters.tripBox) parts.push('Israeli Travellers Trip Box (India & Thailand)');
    if (state.filters.authenticOnly) parts.push(t('filter_authentic'));
    if (state.filters.category) {
      const cat = state.navigation.find((c) => c.slug === state.filters.category);
      if (cat) parts.push(getCategoryLabel(cat));
    }
    if (state.filters.subcategory) parts.push(state.filters.subcategory.replace(/-/g, ' '));
    if (state.filters.region) {
      const reg = state.regions.find((r) => r.slug === state.filters.region);
      if (reg) parts.push(getRegionLabel(reg));
    }
    if (state.filters.dietary) parts.push(state.filters.dietary);
    if (state.filters.size) parts.push(`Size: ${state.filters.size}`);
    if (state.filters.q) parts.push(`Search: "${state.filters.q}"`);

    const totalCount = state.shopTotal || state.products.length;
    if (heading) heading.textContent = parts.length > 0 ? parts.join(' · ') : t('all_products_heading');
    if (countBadge) countBadge.textContent = `(${totalCount} items)`;

    this.renderCategoryPillsBars();

    if (state.catalogueError && state.products.length === 0) {
      grid.innerHTML = `
        <div class="catalogue-error-banner">
          <h3 style="margin:0 0 8px;">Unable to load product catalogue</h3>
          <p style="margin:0 0 14px;color:var(--dm-text-2);">${escapeHtml(state.catalogueError)}</p>
          <button type="button" class="pill-control" onclick="app.loadProducts({ refresh: true })">Retry</button>
        </div>
      `;
      return;
    }

    if (state.products.length === 0) {
      grid.innerHTML = `
        <div class="catalog-empty-state">
          <h3>No matching items in this category</h3>
          <p class="catalog-empty-copy">Select another category above or message us on WhatsApp if you're looking for a specific brand.</p>
          <div class="catalog-empty-actions">
            <a href="${escapeHtml(getWhatsAppUrl())}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp">Ask on WhatsApp</a>
          </div>
        </div>
      `;
      return;
    }

    const loadMoreHtml = state.shopHasMore
      ? `<div class="catalogue-load-more-row">
           <button type="button" class="pill-control btn-cta-secondary" onclick="app.loadMoreShopProducts()">Load more products (${state.products.length} of ${totalCount})</button>
         </div>`
      : '';

    grid.innerHTML = state.products.map((p) => this.renderProductCardHtml(p, 'cat')).join('') + loadMoreHtml;
  },

  // =========================================================================
  // PREDICTIVE LIVE SEARCH
  // =========================================================================
  async handlePredictiveInput(val) {
    const dd = document.getElementById('predictiveDropdown');
    if (!dd) return;
    const q = (val || '').trim();
    if (q.length < 2) {
      dd.style.display = 'none';
      return;
    }

    try {
      const data = await apiFetch(`/api/search/predictive?q=${encodeURIComponent(q)}`);
      let html = '';

      if (data.categories?.length > 0 || data.regions?.length > 0) {
        html += `<div class="predictive-section-title">Kitchens &amp; Aisles</div>`;
        (data.regions || []).forEach((r) => {
          html += `
            <div class="predictive-item" onclick="app.openRegionalPage('${escapeHtml(r.slug)}'); document.getElementById('predictiveDropdown').style.display='none';">
              <span><strong>${escapeHtml(getRegionLabel(r))} Kitchen</strong></span>
              <span style="font-size:0.84rem;font-weight:700;color:var(--dm-green);">Open storefront →</span>
            </div>
          `;
        });
        (data.categories || []).forEach((c) => {
          html += `
            <div class="predictive-item" onclick="app.selectCategory('${escapeHtml(c.parent_slug || c.slug)}'); document.getElementById('predictiveDropdown').style.display='none';">
              <span><strong>${escapeHtml(getCategoryLabel(c))}</strong></span>
              <span style="font-size:0.84rem;font-weight:700;color:var(--dm-green);">View aisle →</span>
            </div>
          `;
        });
      }

      html += `<div class="predictive-section-title">Products</div>`;
      if (!data.products || data.products.length === 0) {
        html += `<div style="padding:10px;font-size:0.9rem;color:var(--dm-text-2);">No instant matches for "${escapeHtml(q)}" — message us on WhatsApp to check our shelf.</div>`;
      } else {
        data.products.forEach((p) => {
          const searchSize = String(p.volume_weight || '').trim();
          html += `
            <div class="predictive-item" onclick="app.openPdpModal('${escapeHtml(p.slug)}'); document.getElementById('predictiveDropdown').style.display='none';">
              <div style="display:flex;align-items:center;gap:10px;">
                <img src="${escapeHtml(p.primary_image_url || PLACEHOLDER_PRODUCT_IMG)}" alt="${escapeHtml(p.title)}" loading="lazy" onerror="this.onerror=null;this.src='${PLACEHOLDER_PRODUCT_IMG}';" />
                <div>
                  <div style="font-weight:600;font-size:0.92rem;color:var(--dm-ink);">${escapeHtml(p.title)}</div>
                  <div style="font-size:0.8rem;color:var(--dm-muted);">${escapeHtml(p.vendor_brand)}${searchSize ? ` · ${escapeHtml(searchSize)}` : ''}</div>
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div style="font-family:var(--dm-font-display);font-weight:800;color:var(--dm-ink);">₪${Number(p.price_ils).toFixed(2)}</div>
              </div>
            </div>
          `;
        });
      }

      dd.innerHTML = html;
      dd.style.display = 'block';
    } catch (e) {
      console.error(e);
    }
  },

  handleSearchSubmit(e) {
    e.preventDefault();
    const input = document.getElementById('globalSearchInput');
    const dd = document.getElementById('predictiveDropdown');
    if (dd) dd.style.display = 'none';
    state.filters.tripBox = false;
    state.filters.q = (input?.value || '').trim();
    this.switchView('shop', true);
    this.loadProducts();
  },

  // =========================================================================
  // PRODUCT DETAIL MODAL (PDP WITH CLICK-TO-ZOOM + FRONT & BACK PHOTOS)
  // =========================================================================
  async openPdpModal(slug) {
    state.activePdpProductId = slug;
    try {
      const data = await apiFetch(`/api/products/${encodeURIComponent(slug)}`);
      const p = data.product;
      const reg = data.region;
      const kitchenCfg = KITCHEN_STOREFRONTS[p.region_slug] || KITCHEN_STOREFRONTS.india;
      const related = data.related_products || [];
      const isWished = (state.wishlist || []).includes(p.id);
      const hasGenuineDiscount = p.compare_at_price_ils && Number(p.compare_at_price_ils) > Number(p.price_ils);

      const backdrop = document.getElementById('pdpModalBackdrop');
      const content = document.getElementById('pdpModalContent');

      const redLabelsHtml = (p.red_labels || [])
        .map((lbl) => `<span class="il-red-label">${escapeHtml(lbl)}</span>`)
        .join(' ');

      const dietaryHtml = (p.dietary_tags || [])
        .map(
          (tag) =>
            `<span style="background:var(--dm-cream);color:var(--dm-green);border:1px solid var(--dm-line-strong);padding:4px 12px;border-radius:999px;font-size:13px;font-weight:700;">${escapeHtml(tag)}</span>`
        )
        .join(' ');

      const nutritionEntries = Object.entries(p.nutrition || {});

      content.innerHTML = `
        <button type="button" class="modal-close-btn" onclick="app.closePdpModal()" aria-label="Close Product Modal">×</button>

        <div style="font-size:14px;color:var(--dm-muted);margin-bottom:14px;padding-right:48px;">
          Dinu Market / ${escapeHtml(reg?.name || kitchenCfg.name)} / ${escapeHtml(data.category?.name || p.category_slug)}
        </div>

        <div class="form-grid-2" style="gap:28px;align-items:start;">
          <div>
            <div class="pdp-zoom-container" onclick="this.classList.toggle('zoomed')" title="Click to toggle 2x zoom">
              <img id="pdpMainImage" src="${escapeHtml(p.primary_image_url || PLACEHOLDER_PRODUCT_IMG)}" alt="${escapeHtml(p.title)}" onerror="this.onerror=null;this.src='${PLACEHOLDER_PRODUCT_IMG}';" />
              <span class="pdp-zoom-hint">Click packet to zoom</span>
            </div>
            ${p.barcode || p.barcode_ean
          ? `<div lang="en" dir="ltr" style="font-size:13px;color:var(--dm-muted);margin:8px 0 4px;font-weight:600;">Barcode: ${escapeHtml(String(p.barcode || p.barcode_ean))}</div>`
          : ''
        }
            ${p.secondary_image_url
          ? `
                  <div style="display:flex;gap:10px;align-items:center;">
                    <button type="button" class="pill-control" style="flex:1;font-size:0.84rem;" onclick="document.getElementById('pdpMainImage').src='${escapeHtml(p.primary_image_url)}'">
                      Front packet
                    </button>
                    <button type="button" class="pill-control" style="flex:1;font-size:0.84rem;" onclick="document.getElementById('pdpMainImage').src='${escapeHtml(p.secondary_image_url)}'">
                      Back Hebrew nutrition label
                    </button>
                  </div>
                `
          : ''
        }
            <div style="margin-top:16px;">
              <h4 style="margin-top:0;">Nutrition per 100g / 100ml (<span lang="he" dir="rtl">סימון תזונתי</span>)</h4>
              ${nutritionEntries.length > 0
          ? `<table class="data-table">
                      <tbody>
                        ${nutritionEntries
            .map(
              ([kName, vVal]) =>
                `<tr><td><strong>${escapeHtml(kName.replace(/_/g, ' ').toUpperCase())}</strong></td><td>${escapeHtml(vVal)}</td></tr>`
            )
            .join('')}
                      </tbody>
                    </table>`
          : `<p style="font-size:14px;color:var(--dm-muted);">Full nutritional table printed on packaging.</p>`
        }
            </div>
          </div>

          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <span class="kitchen-badge-pill" style="color:${kitchenCfg.tintColor};margin-bottom:0;">${escapeHtml(reg?.name || kitchenCfg.name)}</span>
              <span style="font-weight:700;font-size:14px;color:var(--dm-green);text-transform:uppercase;">${escapeHtml(p.vendor_brand)}</span>
              <span style="font-size:14px;color:var(--dm-muted);">SKU: ${escapeHtml(p.sku)}</span>
            </div>

            <h2 style="font-size:1.65rem;margin-bottom:6px;">${escapeHtml(getProductLocalizedTitle(p))}</h2>
            ${p.title_he
          ? `<div lang="he" dir="rtl" style="font-size:1rem;color:var(--dm-text-2);margin-bottom:12px;">${escapeHtml(p.title_he)}</div>`
          : ''
        }

            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
              ${dietaryHtml}
              ${redLabelsHtml}
            </div>

            <div style="background:var(--dm-cream);padding:16px;border-radius:18px;border:1px solid var(--dm-line);margin-bottom:16px;">
              <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;">
                <span id="pdpDynamicPrice" style="font-family:var(--dm-font-display);font-size:1.85rem;font-weight:800;color:var(--dm-ink);">₪${Number(p.price_ils).toFixed(2)}</span>
                ${hasGenuineDiscount
          ? `<span style="text-decoration:line-through;color:var(--dm-muted);font-size:1rem;">₪${Number(p.compare_at_price_ils).toFixed(2)}</span>`
          : ''
        }
              </div>
              <div style="font-size:14px;color:var(--dm-muted);margin-top:4px;">
                Includes 18% VAT (<span lang="he" dir="rtl">כולל מע״מ</span>) · ₪${Number(p.price_per_100_ils).toFixed(2)} per ${escapeHtml(p.unit_measure_type)}${p.volume_weight || p.size_label ? ` · Net: ${escapeHtml(p.volume_weight || p.size_label)}` : ''}
              </div>
            </div>

            <p style="font-size:16px;color:var(--dm-text-2);margin-bottom:16px;">${escapeHtml(getProductLocalizedDesc(p))}</p>

            <div class="form-field">
              <label for="pdpVariantSelect">Pack size</label>
              <select
                id="pdpVariantSelect"
                onchange="const mult = this.options[this.selectedIndex].dataset.mult; document.getElementById('pdpDynamicPrice').textContent = '₪' + (${Number(p.price_ils)} * Number(mult)).toFixed(2);"
              >
                ${(p.variants || [])
          .map(
            (v) =>
              `<option value="${escapeHtml(v.code)}" data-mult="${v.multiplier}">${escapeHtml(v.label)} — ₪${(p.price_ils * v.multiplier).toFixed(2)}</option>`
          )
          .join('')}
              </select>
            </div>

            <div style="display:flex;gap:10px;align-items:center;margin-top:16px;flex-wrap:wrap;">
              <input type="number" id="pdpQtyInput" value="1" min="1" max="99" aria-label="Quantity" style="width:76px;min-height:48px;padding:10px;border:1.5px solid var(--dm-line-strong);border-radius:999px;font-weight:700;text-align:center;" />
              <button
                type="button"
                class="btn-primary btn-cta-lg"
                style="flex:1;"
                onclick="app.addToCart('${escapeHtml(String(p.id))}', document.getElementById('pdpVariantSelect').value, document.getElementById('pdpQtyInput').value)"
              >
                ${escapeHtml(t('add_to_basket'))}
              </button>
              <button
                type="button"
                class="pill-control"
                style="min-height:48px;"
                onclick="app.toggleWishlist('${escapeHtml(String(p.id))}'); app.openPdpModal('${escapeHtml(p.slug)}');"
              >
                ${isWished ? 'Saved' : 'Save'}
              </button>
            </div>

            <div style="margin-top:18px;font-size:14px;color:var(--dm-text-2);border-top:1px solid var(--dm-line);padding-top:12px;line-height:1.6;">
              <div><strong>Ingredients:</strong> ${escapeHtml(p.ingredients || 'See package label.')}</div>
              ${p.allergens?.length > 0
          ? `<div style="color:var(--dm-chili);"><strong>Allergens:</strong> ${escapeHtml(p.allergens.join(', '))}</div>`
          : `<div><strong>Allergens:</strong> None declared (see package label).</div>`
        }
              <div><strong>Importer (Israel):</strong> ${escapeHtml(p.importer_israel)}</div>
              <div><strong>Storage:</strong> ${escapeHtml(p.storage_instructions)}</div>
            </div>
          </div>
        </div>

        ${related.length > 0
          ? `
              <div style="margin-top:22px;border-top:1px solid var(--dm-line);padding-top:16px;">
                <h4>More from this kitchen</h4>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
                  ${related
            .map(
              (rp) => `
                      <div style="border:1px solid var(--dm-line);border-radius:16px;padding:12px;cursor:pointer;background:var(--dm-white);" onclick="app.openPdpModal('${escapeHtml(rp.slug)}')">
                        <div style="height:110px;background:var(--dm-well);border-radius:12px;padding:8px;display:flex;align-items:center;justify-content:center;margin-bottom:8px;">
                          <img src="${escapeHtml(rp.primary_image_url || PLACEHOLDER_PRODUCT_IMG)}" alt="${escapeHtml(rp.title)}" loading="lazy" onerror="this.onerror=null;this.src='${PLACEHOLDER_PRODUCT_IMG}';" style="max-width:100%;max-height:100%;object-fit:contain;" />
                        </div>
                        <div style="font-weight:600;font-size:14px;line-height:1.3;margin-bottom:4px;">${escapeHtml(rp.title)}</div>
                        <div style="font-family:var(--dm-font-display);font-weight:800;color:var(--dm-ink);font-size:15px;">₪${Number(rp.price_ils).toFixed(2)}</div>
                      </div>
                    `
            )
            .join('')}
                </div>
              </div>
            `
          : ''
        }
      `;

      backdrop.style.display = 'flex';
    } catch (err) {
      showToast(err.message);
    }
  },

  closePdpModal() {
    state.activePdpProductId = null;
    const backdrop = document.getElementById('pdpModalBackdrop');
    if (backdrop) backdrop.style.display = 'none';
  },

  async submitProductReview(e, slug) {
    e.preventDefault();
    try {
      const rating = document.getElementById('reviewRatingInput').value;
      const title = document.getElementById('reviewTitleInput').value;
      const body = document.getElementById('reviewBodyInput').value;
      await apiFetch(`/api/products/${encodeURIComponent(slug)}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, title, body })
      });
      showToast('Thank you! Your review has been recorded.');
      this.openPdpModal(slug);
      this.loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  },

  // =========================================================================
  // PERSISTENT SHOPPING BASKET OPERATIONS
  // =========================================================================
  async addToCart(productId, variantCode = 'single', quantity = 1) {
    try {
      const qtyNum = Math.max(1, Number(quantity || 1));
      if (this.isSupabaseAuthed()) {
        const pid = Number(productId);
        const { data: existing } = await state.sbClient
          .from('cart_items')
          .select('id, quantity')
          .eq('customer_id', state.user.id)
          .eq('product_id', pid)
          .maybeSingle();

        if (existing) {
          const { error } = await state.sbClient
            .from('cart_items')
            .update({ quantity: Number(existing.quantity || 0) + qtyNum, updated_at: new Date().toISOString() })
            .eq('id', existing.id);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await state.sbClient.from('cart_items').insert({
            customer_id: state.user.id,
            product_id: pid,
            quantity: qtyNum
          });
          if (error) throw new Error(error.message);
        }
        await this.loadSupabaseCart(state.user.id);
        this.updateHeaderState();
        this.renderCartDrawer();
        this.renderHomepageSections();
        this.renderProductGrid();
        if (state.activeRegionPage) this.renderRegionalPageProducts();
        showToast('Added to basket');
        return;
      }

      const res = await apiFetch('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ product_id: productId, variant_code: variantCode, quantity: qtyNum })
      });
      state.cart = res.cart;
      if (!state.user) {
        this.writeGuestCartStorage(state.cart?.items || []);
      }
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderHomepageSections();
      this.renderProductGrid();
      if (state.activeRegionPage) this.renderRegionalPageProducts();
      showToast(res.message || 'Added to basket');
    } catch (err) {
      showToast(err.message);
    }
  },

  async updateCartItemQuantity(cartItemId, nextQuantity) {
    try {
      if (this.isSupabaseAuthed()) {
        const numericId = Number(cartItemId);
        if (nextQuantity <= 0) {
          const { error } = await state.sbClient
            .from('cart_items')
            .delete()
            .eq('id', numericId)
            .eq('customer_id', state.user.id);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await state.sbClient
            .from('cart_items')
            .update({ quantity: Number(nextQuantity), updated_at: new Date().toISOString() })
            .eq('id', numericId)
            .eq('customer_id', state.user.id);
          if (error) throw new Error(error.message);
        }
        await this.loadSupabaseCart(state.user.id);
        this.updateHeaderState();
        this.renderCartDrawer();
        this.renderHomepageSections();
        this.renderProductGrid();
        if (state.activeRegionPage) this.renderRegionalPageProducts();
        if (document.getElementById('view-checkout').style.display !== 'none') {
          this.renderCheckoutView();
        }
        return;
      }

      const res = await apiFetch(`/api/cart/items/${encodeURIComponent(cartItemId)}`, {
        method: nextQuantity <= 0 ? 'DELETE' : 'PATCH',
        body: JSON.stringify({ quantity: nextQuantity })
      });
      state.cart = res.cart;
      if (!state.user) {
        this.writeGuestCartStorage(state.cart?.items || []);
      }
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderHomepageSections();
      this.renderProductGrid();
      if (state.activeRegionPage) this.renderRegionalPageProducts();
      if (document.getElementById('view-checkout').style.display !== 'none') {
        this.renderCheckoutView();
      }
    } catch (err) {
      showToast(err.message);
    }
  },

  async applyPromoCode(e) {
    e.preventDefault();
    const input = document.getElementById('cartPromoInput');
    const code = (input?.value || '').trim();
    try {
      const res = await apiFetch('/api/cart/discount', {
        method: 'POST',
        body: JSON.stringify({ code })
      });
      state.cart = res.cart;
      this.updateHeaderState();
      this.renderCartDrawer();
      if (document.getElementById('view-checkout').style.display !== 'none') {
        this.renderCheckoutView();
      }
      showToast(res.message);
    } catch (err) {
      showToast(err.message);
    }
  },

  toggleCartDrawer(open) {
    const bd = document.getElementById('cartDrawerBackdrop');
    if (!bd) return;
    if (open) {
      this.renderCartDrawer();
      bd.style.display = 'flex';
    } else {
      bd.style.display = 'none';
    }
  },

  toggleMobileDrawer(open) {
    const bd = document.getElementById('mobileDrawerBackdrop');
    if (bd) bd.style.display = open ? 'flex' : 'none';
  },

  renderCartDrawer() {
    const barEl = document.getElementById('cartFreeShippingBar');
    const itemsEl = document.getElementById('cartDrawerItems');
    const footerEl = document.getElementById('cartDrawerFooter');
    if (!itemsEl) return;

    const cart = state.cart;
    const { freeThreshold } = getSupportDetails();
    const subtotal = Number(cart.discounted_subtotal_ils ?? cart.subtotal_ils ?? 0);
    const remainingForFree = Math.max(0, Number((freeThreshold - subtotal).toFixed(2)));

    if (barEl) {
      barEl.innerHTML = `
        <div>Domestic Delivery Across Israel Only · All Prices Include 18% VAT (₪ ILS)</div>
        <div style="font-size:13px;color:var(--dm-green);margin-top:3px;">
          ${freeThreshold > 0
          ? remainingForFree <= 0 && (cart.item_count || 0) > 0
            ? `Unlocked free standard delivery across Gush Dan (over ₪${freeThreshold})`
            : `Add ₪${remainingForFree.toFixed(2)} more for free delivery over ₪${freeThreshold}`
          : ''
        }
        </div>
      `;
    }

    if (!cart.items || cart.items.length === 0) {
      itemsEl.innerHTML = `
        <div class="cart-empty-state">
          <h4 style="font-size:1.25rem;margin-bottom:8px;">Your basket is empty</h4>
          <p style="font-size:15px;color:var(--dm-text-2);margin-bottom:20px;">
            Mix groceries from the Philippines, Thailand, India and Sri Lanka in one basket — delivered tomorrow across Israel.
          </p>
          <button type="button" class="btn-primary" onclick="app.toggleCartDrawer(false)">Continue shopping</button>
        </div>
      `;
      footerEl.innerHTML = '';
      return;
    }

    itemsEl.innerHTML = cart.items
      .map(
        (item) => `
        <div class="cart-line-item">
          <img src="${escapeHtml(item.primary_image_url || PLACEHOLDER_PRODUCT_IMG)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.onerror=null;this.src='${PLACEHOLDER_PRODUCT_IMG}';" />
          <div>
            <div style="font-weight:600;font-size:15px;line-height:1.3;">${escapeHtml(item.title)}</div>
            <div style="font-size:14px;color:var(--dm-muted);margin:2px 0 8px;">${escapeHtml(item.variant_label)} · ₪${Number(item.unit_price_ils).toFixed(2)}</div>
            <div class="inline-qty-stepper" style="height:38px;">
              <button type="button" class="qty-step-btn" style="height:38px;width:34px;" onclick="app.updateCartItemQuantity('${escapeHtml(item.cart_item_id)}', ${item.quantity - 1})" aria-label="Decrease quantity">−</button>
              <span>${item.quantity}</span>
              <button type="button" class="qty-step-btn" style="height:38px;width:34px;" onclick="app.updateCartItemQuantity('${escapeHtml(item.cart_item_id)}', ${item.quantity + 1})" aria-label="Increase quantity">+</button>
            </div>
          </div>
          <div class="cart-line-end">
            <div style="font-family:var(--dm-font-display);font-weight:800;color:var(--dm-ink);">₪${Number(item.line_total_ils).toFixed(2)}</div>
            <button type="button" style="background:none;border:none;color:var(--dm-chili);font-size:14px;font-weight:600;cursor:pointer;margin-top:8px;min-height:36px;padding:0;" onclick="app.updateCartItemQuantity('${escapeHtml(item.cart_item_id)}', 0)">Remove</button>
          </div>
        </div>
      `
      )
      .join('');

    footerEl.innerHTML = `
      <form onsubmit="app.applyPromoCode(event)" style="display:flex;gap:8px;margin-bottom:12px;">
        <input
          type="text"
          id="cartPromoInput"
          placeholder="Promo code (WELCOME10, DINU25)"
          value="${escapeHtml(cart.discount_code || '')}"
          style="flex:1;min-height:44px;padding:8px 14px;border:1.5px solid var(--dm-line-strong);border-radius:999px;font-size:14px;background:var(--dm-white);"
        />
        <button type="submit" class="pill-control">Apply</button>
      </form>

      <div style="font-size:15px;display:flex;flex-direction:column;gap:6px;margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;">
          <span>Subtotal (${cart.item_count} items):</span>
          <strong>₪${Number(cart.subtotal_ils).toFixed(2)}</strong>
        </div>
        ${cart.discount_amount_ils > 0
        ? `<div style="display:flex;justify-content:space-between;color:var(--dm-chili);">
                 <span>Discount (${escapeHtml(cart.discount_code)}):</span>
                 <strong>−₪${Number(cart.discount_amount_ils).toFixed(2)}</strong>
               </div>`
        : ''
      }
        <div style="display:flex;justify-content:space-between;">
          <span>Delivery (${escapeHtml(cart.zone_name || 'Israel')}):</span>
          <strong>${cart.shipping_cost_ils === 0 ? '<span style="color:var(--dm-green);">FREE (₪0.00)</span>' : '₪' + Number(cart.shipping_cost_ils).toFixed(2)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:1.1rem;border-top:1px solid var(--dm-line);padding-top:10px;margin-top:4px;color:var(--dm-ink);">
          <strong>Total (incl. 18% VAT):</strong>
          <strong style="font-family:var(--dm-font-display);">₪${Number(cart.total_ils).toFixed(2)}</strong>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <button type="button" class="btn-primary btn-cta-lg" style="width:100%;" onclick="app.toggleCartDrawer(false); app.switchView('checkout');">
          Proceed to Checkout →
        </button>
        <button type="button" class="pill-control" style="width:100%;" onclick="app.toggleCartDrawer(false)">
          Continue Shopping
        </button>
      </div>
    `;
  },

  // =========================================================================
  // VIEW ROUTING (/, /shop, /ph, /th, /in, /lk, Checkout, Account, Admin)
  // =========================================================================
  navigateToHome() {
    state.activeRegionPage = null;
    this.switchView('storefront', true);
  },

  switchView(viewName, scrollToTop = true, pushUrl = true) {
    state.currentView = viewName;
    document.body.setAttribute('data-view', viewName);
    ['storefront', 'shop', 'region', 'checkout', 'account', 'admin'].forEach((v) => {
      const el = document.getElementById(`view-${v}`);
      if (el) el.style.display = v === viewName ? 'block' : 'none';
    });

    // Show shared top catalog navigation (Home, Shop by Country, Categories) on Regional and All Products pages
    const searchSlot = document.getElementById('headerSearchSlot');
    const pillsSlot = document.getElementById('headerKitchenPillsSlot');
    const topBannerSlot = document.getElementById('regionTopBannerSlot');
    if (viewName === 'region' || viewName === 'shop') {
      if (searchSlot) searchSlot.style.display = 'none';
      if (pillsSlot) {
        pillsSlot.style.display = 'flex';
        this.renderHeaderKitchenPills();
      }
      if (topBannerSlot) {
        if (viewName === 'region') {
          topBannerSlot.style.display = 'block';
        } else {
          topBannerSlot.style.display = 'none';
          topBannerSlot.innerHTML = '';
        }
      }
    } else {
      if (searchSlot) searchSlot.style.display = 'block';
      if (pillsSlot) pillsSlot.style.display = 'none';
      if (topBannerSlot) {
        topBannerSlot.style.display = 'none';
        topBannerSlot.innerHTML = '';
      }
    }

    if (pushUrl) {
      this.syncCatalogUrl(true);
    }

    this.syncWhatsAppLinks();
    this.syncHeaderHeight();

    if (viewName === 'checkout') this.renderCheckoutView();
    if (viewName === 'account') this.loadAndRenderAccountView();
    if (viewName === 'admin') {
      this.loadAndRenderAdminView();
    }
    if (scrollToTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  },

  handleAccountClick() {
    if (state.user) {
      this.switchView('account');
    } else {
      this.openAuthModal('login');
    }
  },

  switchCustomerAccount() {
    this.openAuthModal('login');
  },

  togglePasswordVisibility(inputId, btnEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    if (btnEl) {
      btnEl.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
      btnEl.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      btnEl.textContent = isHidden ? 'Hide' : 'Show';
    }
  },

  // =========================================================================
  // AUTHENTICATION MODAL & DEMO QUICK LOGINS
  // =========================================================================
  openAuthModal(mode = 'login') {
    state.activeAuthModalMode = mode;
    state.activePolicyModalType = null;
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');

    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.closeGenericModal()" aria-label="Close modal">×</button>
      <div class="auth-modal-head">
        <img src="images/brand/dinu-logo.png" alt="Dinu Market" class="auth-modal-logo" />
        <h3 style="margin:8px 0 4px;">${mode === 'register' ? 'Create Your Dinu Market Account' : 'Sign In to Dinu Market'}</h3>
        <p style="font-size:14px;color:var(--dm-text-2);margin:0;">
          Any items currently in your basket are automatically kept when you sign in.
        </p>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:16px;">
        <button type="button" class="${mode === 'login' ? 'btn-primary' : 'pill-control'}" style="flex:1;" onclick="app.openAuthModal('login')">Sign In</button>
        <button type="button" class="${mode === 'register' ? 'btn-primary' : 'pill-control'}" style="flex:1;" onclick="app.openAuthModal('register')">Register</button>
        <button type="button" class="${mode === 'reset' ? 'btn-primary' : 'pill-control'}" style="flex:1;" onclick="app.openAuthModal('reset')">Reset Password</button>
      </div>

      ${mode === 'login'
        ? `
            <form onsubmit="app.submitLoginForm(event)">
              <div class="form-field">
                <label>Email Address</label>
                <input type="email" id="authEmailInput" required placeholder="customer@dinumarket.co.il" value="customer@dinumarket.co.il" />
              </div>
              <div class="form-field">
                <label for="authPasswordInput">Password</label>
                <div class="password-input-wrap">
                  <input type="password" id="authPasswordInput" required placeholder="••••••••" value="Customer2026!" />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    aria-label="Show password"
                    aria-pressed="false"
                    onclick="app.togglePasswordVisibility('authPasswordInput', this)"
                  >Show</button>
                </div>
              </div>
              <button type="submit" class="btn-primary btn-cta-lg" style="width:100%;">Sign In &amp; Sync Basket</button>
            </form>
            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--dm-line);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <button type="button" class="pill-control" onclick="app.quickDemoLogin('customer')">Demo Customer</button>
              <button type="button" class="pill-control" onclick="app.quickDemoLogin('admin')">Admin Dashboard</button>
            </div>
          `
        : mode === 'register'
          ? `
            <form onsubmit="app.submitRegisterForm(event)">
              <div class="form-field">
                <label>Full Name</label>
                <input type="text" id="regNameInput" required placeholder="e.g., Yael Mizrahi" />
              </div>
              <div class="form-field">
                <label>Email Address</label>
                <input type="email" id="regEmailInput" required placeholder="yael@example.co.il" />
              </div>
              <div class="form-field">
                <label>Israeli Mobile Phone (for Courier SMS)</label>
                <input type="tel" id="regPhoneInput" required placeholder="054-123-4567" />
              </div>
              <div class="form-field">
                <label for="regPasswordInput">Password (Min. 8 characters, hashed with scrypt)</label>
                <div class="password-input-wrap">
                  <input type="password" id="regPasswordInput" required minlength="8" placeholder="At least 8 characters" />
                  <button
                    type="button"
                    class="password-toggle-btn"
                    aria-label="Show password"
                    aria-pressed="false"
                    onclick="app.togglePasswordVisibility('regPasswordInput', this)"
                  >Show</button>
                </div>
              </div>
              <label class="filter-check-row" style="margin-bottom:14px;">
                <input type="checkbox" id="regMarketingCheck" />
                <span style="font-size:0.8rem;">Opt-in to promotional offers (Unchecked by default per Israeli Section 30A Privacy Law)</span>
              </label>
              <button type="submit" class="btn-primary" style="width:100%;padding:12px;">Create Account &amp; Preserve Basket</button>
            </form>
          `
          : `
            <form onsubmit="app.requestPasswordResetCode(event)" style="margin-bottom:14px;">
              <div class="form-field">
                <label>Step 1: Enter Account Email to Receive 6-Digit Reset OTP</label>
                <div style="display:flex;gap:8px;">
                  <input type="email" id="resetEmailInput" required placeholder="customer@dinumarket.co.il" value="customer@dinumarket.co.il" style="flex:1;" />
                  <button type="submit" class="btn-outline" style="padding:8px 12px;font-size:0.8rem;">Send Code</button>
                </div>
              </div>
            </form>
            <form onsubmit="app.confirmPasswordReset(event)">
              <div class="form-field">
                <label>Step 2: 6-Digit Verification Code</label>
                <input type="text" id="resetCodeInput" required placeholder="Enter 6-digit code" />
              </div>
              <div class="form-field">
                <label>New Password (Min. 8 characters)</label>
                <input type="password" id="resetNewPassInput" required minlength="8" placeholder="New strong password" />
              </div>
              <button type="submit" class="btn-primary" style="width:100%;padding:12px;">Reset Password</button>
            </form>
          `
      }
    `;
    bd.style.display = 'flex';
  },

  closeGenericModal() {
    state.activePolicyModalType = null;
    state.activeAuthModalMode = null;
    const bd = document.getElementById('genericModalBackdrop');
    if (bd) bd.style.display = 'none';
  },

  async submitLoginForm(e) {
    e.preventDefault();
    try {
      const email = document.getElementById('authEmailInput').value.trim();
      const password = document.getElementById('authPasswordInput').value;

      // Attempt Supabase Auth first when client is initialized
      if (state.sbClient) {
        const { data, error } = await state.sbClient.auth.signInWithPassword({ email, password });
        if (!error && data?.user) {
          await this.hydrateSupabaseCustomerSession(data.user);
          this.closeGenericModal();
          showToast(`Welcome back, ${state.user?.full_name || email}!`);
          if (state.user?.role === 'admin') {
            this.switchView('admin');
          } else if (document.getElementById('view-checkout').style.display !== 'none') {
            this.renderCheckoutView();
          }
          return;
        }
      }

      // Fallback to server session auth (e.g., demo accounts)
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      state.user = res.user;
      state.cart = res.cart;
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderProductGrid();
      this.closeGenericModal();
      showToast(res.message);
      if (document.getElementById('view-checkout').style.display !== 'none') {
        this.renderCheckoutView();
      }
    } catch (err) {
      showToast(err.message);
    }
  },

  async submitRegisterForm(e) {
    e.preventDefault();
    try {
      const full_name = document.getElementById('regNameInput').value.trim();
      const email = document.getElementById('regEmailInput').value.trim();
      const phone = document.getElementById('regPhoneInput').value.trim();
      const password = document.getElementById('regPasswordInput').value;
      const marketing_opt_in = document.getElementById('regMarketingCheck').checked;

      if (state.sbClient) {
        const isLocalhostOrigin =
          window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const signUpOptions = {
          data: { full_name, phone }
        };
        if (!isLocalhostOrigin && /^https?:\/\//i.test(window.location.origin)) {
          signUpOptions.emailRedirectTo = window.location.origin;
        }
        const { data, error } = await state.sbClient.auth.signUp({
          email,
          password,
          options: signUpOptions
        });
        if (error) {
          throw new Error(error.message);
        }
        if (data?.user && data?.session) {
          await state.sbClient
            .from('customers')
            .upsert(
              {
                id: data.user.id,
                full_name,
                email: email.toLowerCase(),
                phone: phone || null,
                role: 'customer'
              },
              { onConflict: 'id' }
            );
          await this.hydrateSupabaseCustomerSession(data.user);
          this.closeGenericModal();
          showToast(`Welcome to Dinu Market, ${full_name}! Your account is ready.`);
          if (document.getElementById('view-checkout').style.display !== 'none') {
            this.renderCheckoutView();
          }
          return;
        }
        if (data?.user && !data?.session) {
          this.closeGenericModal();
          showToast('Account created! Please check your email to confirm your address before signing in.');
          return;
        }
      }

      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ full_name, email, phone, password, marketing_opt_in })
      });
      state.user = res.user;
      state.cart = res.cart;
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderProductGrid();
      this.closeGenericModal();
      showToast(res.message);
      if (document.getElementById('view-checkout').style.display !== 'none') {
        this.renderCheckoutView();
      }
    } catch (err) {
      showToast(err.message);
    }
  },

  async quickDemoLogin(role) {
    try {
      const credentials =
        role === 'admin'
          ? { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
          : { email: 'customer@dinumarket.co.il', password: 'Customer2026!' };

      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials)
      });
      state.user = res.user;
      state.cart = res.cart;
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderProductGrid();
      this.closeGenericModal();
      showToast(res.message);
      if (role === 'admin') {
        this.switchView('admin');
      } else if (document.getElementById('view-checkout').style.display !== 'none') {
        this.renderCheckoutView();
      }
    } catch (err) {
      showToast(err.message);
    }
  },

  async logout() {
    try {
      if (state.sbClient) {
        await state.sbClient.auth.signOut().catch(() => { });
      }
      const res = await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => ({ message: 'Signed out.' }));
      state.user = null;
      state.cart = res.cart || this.buildHydratedCartFromRows(this.readGuestCartStorage());
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderProductGrid();
      this.switchView('storefront');
      showToast(res.message || 'Signed out.');
    } catch (err) {
      showToast(err.message);
    }
  },

  // =========================================================================
  // SECTIONS 9, 10, 11, 12: ISRAEL-ONLY CHECKOUT (GUEST CHECKOUT + CUSTOMER ACCOUNTS)
  // =========================================================================
  async renderCheckoutView() {
    const container = document.getElementById('view-checkout');
    if (!container) return;

    if (this.isSupabaseAuthed()) {
      await this.loadSupabaseCart(state.user.id);
    } else {
      const cartRes = await apiFetch(
        `/api/cart?zone=${encodeURIComponent(state.checkout.zone_code)}&deliveryMethod=${encodeURIComponent(state.checkout.delivery_method)}`
      );
      state.cart = cartRes.cart;
    }
    this.updateHeaderState();

    if (this.isSupabaseAuthed()) {
      const u = state.user;
      if (!state.checkout.recipient_name && u.full_name) {
        const parts = u.full_name.split(' ');
        state.checkout.first_name = state.checkout.first_name || parts[0] || '';
        state.checkout.last_name = state.checkout.last_name || parts.slice(1).join(' ') || '';
        state.checkout.recipient_name = u.full_name;
      }
      if (!state.checkout.email && u.email) state.checkout.email = u.email;
      if (!state.checkout.phone && u.phone) state.checkout.phone = u.phone;
      if (!state.checkout.street_address && u.default_address) state.checkout.street_address = u.default_address;
      if (!state.checkout.city && u.city) state.checkout.city = u.city;
      if (!state.checkout.postal_code && u.postal_code) state.checkout.postal_code = u.postal_code;
      if (!state.checkout.delivery_notes && u.delivery_notes) state.checkout.delivery_notes = u.delivery_notes;
    } else if (state.user) {
      try {
        const acc = await apiFetch('/api/account');
        state.accountData.addresses = acc.addresses || [];
        if (!state.checkout.street_address && state.accountData.addresses.length > 0) {
          const def = state.accountData.addresses[0];
          const nameParts = (def.recipient_name || state.user.full_name || '').split(' ');
          state.checkout.first_name = state.checkout.first_name || nameParts[0] || '';
          state.checkout.last_name = state.checkout.last_name || nameParts.slice(1).join(' ') || '';
          state.checkout.recipient_name = def.recipient_name;
          state.checkout.email = state.checkout.email || state.user.email || '';
          state.checkout.phone = def.phone;
          state.checkout.city = def.city;
          state.checkout.zone_code = def.zone_code;
          state.checkout.street_address = def.street_address;
          state.checkout.building_number = state.checkout.building_number || '12';
          state.checkout.apartment_floor = def.apartment_floor;
          state.checkout.entrance_code = def.entrance_code;
          state.checkout.postal_code = def.postal_code || '6439602';
          state.checkout.delivery_notes = def.delivery_notes;
        }
      } catch { }
    }

    const isHe = state.lang === 'he';
    const steps = [
      tc('step1_chip'),
      tc('step2_chip'),
      tc('step3_chip'),
      tc('step4_chip'),
      tc('step5_chip'),
      tc('step6_chip'),
      tc('step7_chip'),
      tc('step8_chip'),
      tc('step9_chip')
    ];

    if (state.checkout.last_confirmed_order) {
      const ord = state.checkout.last_confirmed_order;
      container.innerHTML = `
        <div class="checkout-steps-bar">
          ${steps.map((s) => `<div class="checkout-step-chip done">${escapeHtml(s)}</div>`).join('')}
        </div>

        <div class="card-panel" style="border-top:5px solid var(--brand-green);max-width:860px;margin:0 auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;border-bottom:2px solid var(--border);padding-bottom:16px;margin-bottom:18px;">
            <div>
              ${ord.is_test_order
          ? `<span style="display:inline-block;background:#FEF3C7;border:1px solid #D97706;color:#92400E;font-size:0.78rem;font-weight:800;padding:3px 10px;border-radius:999px;margin-inline-end:6px;">TEST ORDER (SANDBOX)</span>`
          : ''
        }
              <span class="badge-authentic" style="font-size:0.8rem;">${escapeHtml(tc('conf_badge'))} ${escapeHtml(this.formatOrderStatusLabel(ord.status || 'confirmed'))}</span>
              <h2 style="margin:6px 0 2px;">${escapeHtml(tc('conf_thank_you'))} <span dir="ltr">${escapeHtml(ord.order_number)}</span> ${escapeHtml(tc('conf_is_confirmed'))}</h2>
              <div style="font-size:0.88rem;color:var(--text-secondary);">
                ${escapeHtml(tc('conf_tax_invoice'))} <strong dir="ltr">${escapeHtml(ord.tax_invoice_number)}</strong> • ${escapeHtml(tc('conf_tx_ref'))} <strong dir="ltr">${escapeHtml(ord.transaction_ref)}</strong>
              </div>
            </div>
            <button type="button" class="btn-outline" onclick="window.print()">${escapeHtml(tc('print_receipt'))}</button>
          </div>

          <div class="form-grid-2" style="margin-bottom:18px;">
            <div style="background:var(--surface);padding:14px;border-radius:8px;">
              <h4>${escapeHtml(tc('conf_delivery_heading'))}</h4>
              <div style="font-size:0.86rem;">
                <strong>${escapeHtml(tc('conf_recipient'))}</strong> ${escapeHtml(ord.shipping_address.recipient_name)} (<span dir="ltr">${escapeHtml(ord.shipping_address.phone)}</span>)<br/>
                <strong>${escapeHtml(tc('conf_address'))}</strong> ${escapeHtml(ord.shipping_address.street_address)} ${escapeHtml(ord.shipping_address.building_number || '')}, ${escapeHtml(ord.shipping_address.apartment_floor || '')}, ${escapeHtml(ord.shipping_address.city)} <span dir="ltr">${escapeHtml(ord.shipping_address.postal_code || '')}</span>, Israel (${escapeHtml(ord.zone_code || '')})<br/>
                <strong>${escapeHtml(tc('conf_carrier'))}</strong> ${escapeHtml(ord.carrier_name)}<br/>
                <strong>${escapeHtml(tc('conf_tracking'))}</strong> <span dir="ltr" style="color:var(--brand-forest);font-weight:800;">${escapeHtml(ord.tracking_number)}</span>
              </div>
            </div>
            <div style="background:var(--surface);padding:14px;border-radius:8px;">
              <h4>${escapeHtml(tc('conf_email_heading'))}</h4>
              <div style="font-size:0.86rem;">
                <strong>${escapeHtml(tc('conf_sent_to'))}</strong> <span dir="ltr">${escapeHtml(ord.email_sent_to || ord.customer_email)}</span>${ord.is_test_order ? ' <span style="color:#B45309;font-weight:700;">(Test Mode Override)</span>' : ''}<br/>
                ${ord.email_subject ? `<strong>${escapeHtml(tc('conf_subject'))}</strong> <span dir="ltr">${escapeHtml(ord.email_subject)}</span><br/>` : ''}
                <strong>${escapeHtml(tc('conf_pay_status'))}</strong> ${escapeHtml(this.formatOrderStatusLabel(ord.payment_status || 'unpaid'))}<br/>
                <strong>${escapeHtml(tc('conf_pay_method'))}</strong> <span dir="ltr">${escapeHtml(String(ord.payment_method || '').toUpperCase())} ${ord.card_last4 ? '(•••• ' + escapeHtml(ord.card_last4) + ')' : ''}</span><br/>
                <strong>${escapeHtml(tc('conf_total_paid'))}</strong> <span dir="ltr" style="font-size:1.1rem;font-weight:800;color:var(--brand-forest);">₪${Number(ord.total_ils).toFixed(2)}</span> (<span dir="ltr">₪${Number(ord.vat_included_ils).toFixed(2)}</span>)
              </div>
            </div>
          </div>

          <h4>${escapeHtml(tc('conf_itemized_heading'))}</h4>
          <table class="data-table" style="margin-bottom:20px;">
            <thead>
              <tr><th>${escapeHtml(tc('col_product'))}</th><th>${escapeHtml(tc('col_variant'))}</th><th>${escapeHtml(tc('col_qty'))}</th><th>${escapeHtml(tc('col_unit_price'))}</th><th>${escapeHtml(tc('col_line_total'))}</th></tr>
            </thead>
            <tbody>
              ${(ord.items || [])
          .map(
            (it) => `
                  <tr>
                    <td><strong>${escapeHtml(it.title)}</strong></td>
                    <td>${escapeHtml(it.variant_label)}</td>
                    <td>${it.quantity}</td>
                    <td dir="ltr">₪${Number(it.unit_price_ils).toFixed(2)}</td>
                    <td dir="ltr"><strong>₪${Number(it.line_total_ils).toFixed(2)}</strong></td>
                  </tr>
                `
          )
          .join('')}
            </tbody>
          </table>

          <div class="modal-actions-end">
            ${state.user
          ? `<button type="button" class="btn-outline" onclick="state.checkout.last_confirmed_order=null; app.switchView('account');">
                     ${escapeHtml(tc('view_order_history'))}
                   </button>`
          : ''
        }
            <button type="button" class="btn-primary" onclick="state.checkout.last_confirmed_order=null; app.switchView('storefront');">
              ${escapeHtml(tc('continue_shopping'))}
            </button>
          </div>
        </div>
      `;
      return;
    }

    const activeZone = state.shippingZones.find((z) => z.zone_code === state.checkout.zone_code) || state.shippingZones[0] || {};
    const activeZoneLabel = isHe && activeZone.name_he ? activeZone.name_he : activeZone.name_en || '';

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;">${escapeHtml(tc('page_title'))}</h2>
        <button type="button" class="btn-outline" onclick="app.switchView('storefront')">${escapeHtml(tc('back_to_storefront'))}</button>
      </div>

      <div class="checkout-steps-bar" role="navigation" aria-label="Checkout Steps">
        ${steps
        .map(
          (s, idx) =>
            `<button type="button" class="checkout-step-chip" onclick="app.jumpToCheckoutStep(${idx})">${escapeHtml(s)}</button>`
        )
        .join('')}
      </div>

      <div class="checkout-grid">
        <div>
          <!-- STEP 1: GUEST CHECKOUT OR SIGNED-IN CUSTOMER ACCOUNT -->
          <div class="card-panel" id="checkoutStep1">
            <h3>${escapeHtml(tc('step1_heading'))}</h3>
            ${state.user
        ? `<div style="display:flex;justify-content:space-between;align-items:center;background:#E8F6EE;padding:12px 16px;border-radius:8px;border:1px solid var(--brand-green);gap:12px;flex-wrap:wrap;">
                     <div>
                       <strong>${escapeHtml(tc('signed_in_as'))} ${escapeHtml(state.user.full_name)}</strong> (<span dir="ltr">${escapeHtml(state.user.email)}</span>)
                       <div style="font-size:0.8rem;color:var(--brand-forest);">${escapeHtml(tc('signed_in_note'))}</div>
                     </div>
                     <button type="button" class="btn-outline" style="padding:6px 12px;font-size:0.78rem;" onclick="app.logout()">${escapeHtml(tc('switch_guest'))}</button>
                   </div>`
        : `<div style="background:var(--surface);border:1.5px solid var(--brand-gold);padding:14px 16px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
                     <div>
                       <strong>${escapeHtml(tc('guest_enabled'))}</strong>
                       <div style="font-size:0.82rem;color:var(--text-secondary);">${escapeHtml(tc('guest_note'))}</div>
                     </div>
                     <div style="display:flex;gap:8px;flex-wrap:wrap;">
                       <button type="button" class="btn-primary" style="padding:7px 14px;font-size:0.82rem;" onclick="app.openAuthModal('login')">${escapeHtml(tc('sign_in'))}</button>
                       <button type="button" class="btn-outline" style="padding:7px 14px;font-size:0.82rem;" onclick="app.openAuthModal('register')">${escapeHtml(tc('register'))}</button>
                       <button type="button" class="btn-secondary" style="padding:7px 14px;font-size:0.82rem;" onclick="app.quickDemoLogin('customer')">${escapeHtml(tc('demo_customer'))}</button>
                     </div>
                   </div>`
      }
          </div>

          <form onsubmit="app.submitCheckoutOrder(event)">
            <!-- STEP 2: DELIVERY ADDRESS & CONTACT DETAILS -->
            <div class="card-panel" id="checkoutStep2">
              <h3>${escapeHtml(tc('step2_heading'))}</h3>
              <div style="background:#FFF8EB;border:1px solid var(--brand-gold);padding:10px 14px;border-radius:6px;font-size:0.83rem;margin-bottom:14px;">
                <strong>${escapeHtml(tc('scope_label'))}</strong> ${escapeHtml(tc('scope_text'))}
              </div>

              ${state.accountData.addresses.length > 0
        ? `<div style="margin-bottom:14px;">
                       <label style="font-size:0.82rem;font-weight:700;display:block;margin-bottom:6px;">${escapeHtml(tc('saved_addr_label'))}</label>
                       <div style="display:flex;gap:8px;flex-wrap:wrap;">
                         ${state.accountData.addresses
          .map(
            (a, i) => `
                             <button type="button" class="btn-outline" style="padding:6px 12px;font-size:0.8rem;" onclick="app.SelectSavedAddressInCheckout(${i})">
                               ${escapeHtml(a.label)}: ${escapeHtml(a.street_address)}, ${escapeHtml(a.city)}
                             </button>
                           `
          )
          .join('')}
                       </div>
                     </div>`
        : ''
      }

              <div class="form-grid-2">
                <div class="form-field">
                  <label>${escapeHtml(tc('first_name'))}</label>
                  <input type="text" required value="${escapeHtml(state.checkout.first_name || (state.user?.full_name || '').split(' ')[0] || '')}" oninput="state.checkout.first_name=this.value; state.checkout.recipient_name=(state.checkout.first_name + ' ' + (state.checkout.last_name||'')).trim();" placeholder="Maya" />
                </div>
                <div class="form-field">
                  <label>${escapeHtml(tc('last_name'))}</label>
                  <input type="text" required value="${escapeHtml(state.checkout.last_name || (state.user?.full_name || '').split(' ').slice(1).join(' ') || '')}" oninput="state.checkout.last_name=this.value; state.checkout.recipient_name=((state.checkout.first_name||'') + ' ' + state.checkout.last_name).trim();" placeholder="Shapira" />
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-field">
                  <label>${escapeHtml(tc('email_label'))}</label>
                  <input type="email" dir="ltr" required value="${escapeHtml(state.checkout.email || state.user?.email || '')}" oninput="state.checkout.email=this.value" placeholder="maya@example.co.il" />
                </div>
                <div class="form-field">
                  <label>${escapeHtml(tc('phone_label'))}</label>
                  <input type="tel" dir="ltr" required value="${escapeHtml(state.checkout.phone || state.user?.phone || '')}" oninput="state.checkout.phone=this.value" placeholder="052-555-7890" />
                </div>
              </div>

              <div class="form-field">
                <label>${escapeHtml(tc('zone_label'))}</label>
                <select onchange="state.checkout.zone_code=this.value; app.renderCheckoutView();">
                  ${state.shippingZones
        .map(
          (z) => `
                      <option value="${escapeHtml(z.zone_code)}" ${state.checkout.zone_code === z.zone_code ? 'selected' : ''}>
                        ${escapeHtml(isHe && z.name_he ? z.name_he : `${z.name_en} (${z.name_he})`)}
                      </option>
                    `
        )
        .join('')}
                </select>
              </div>

              <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:12px;">
                <div class="form-field">
                  <label>${escapeHtml(tc('street_label'))}</label>
                  <input type="text" required value="${escapeHtml(state.checkout.street_address)}" oninput="state.checkout.street_address=this.value" placeholder="Dizengoff St" />
                </div>
                <div class="form-field">
                  <label>${escapeHtml(tc('building_label'))}</label>
                  <input type="text" dir="ltr" required value="${escapeHtml(state.checkout.building_number || '124')}" oninput="state.checkout.building_number=this.value" placeholder="124" />
                </div>
                <div class="form-field">
                  <label>${escapeHtml(tc('apt_label'))}</label>
                  <input type="text" value="${escapeHtml(state.checkout.apartment_floor)}" oninput="state.checkout.apartment_floor=this.value" placeholder="Apt 9, Floor 3" />
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-field">
                  <label>${escapeHtml(tc('city_label'))}</label>
                  <input type="text" required value="${escapeHtml(state.checkout.city)}" oninput="state.checkout.city=this.value" placeholder="Tel Aviv, Jerusalem, Haifa..." />
                </div>
                <div class="form-field">
                  <label>${escapeHtml(tc('postcode_label'))}</label>
                  <input type="text" dir="ltr" required pattern="\\d{7}" maxlength="7" value="${escapeHtml(state.checkout.postal_code || '6439602')}" oninput="state.checkout.postal_code=this.value" placeholder="6439602" />
                </div>
              </div>

              <div class="form-field">
                <label>${escapeHtml(tc('notes_label'))}</label>
                <input type="text" value="${escapeHtml(state.checkout.delivery_notes)}" oninput="state.checkout.delivery_notes=this.value" placeholder="Entrance code 1234#, leave by door..." />
              </div>
            </div>

            <!-- STEP 3 & STEP 4: DELIVERY METHOD SELECTION & COST CALCULATION -->
            <div class="card-panel" id="checkoutStep34">
              <h3>${escapeHtml(tc('step34_heading'))}</h3>
              <p style="font-size:0.84rem;color:var(--text-secondary);margin-top:0;">
                ${escapeHtml(tc('selected_zone'))} <strong>${escapeHtml(activeZoneLabel)}</strong> • ${escapeHtml(tc('est_timeframe'))} ${escapeHtml(activeZone.estimated_days || '1–3 Business Days')}
              </p>

              <div style="display:flex;flex-direction:column;gap:10px;">
                <label style="display:flex;justify-content:space-between;align-items:center;padding:12px;border:2px solid ${state.checkout.delivery_method === 'standard' ? 'var(--brand-forest)' : 'var(--border)'};border-radius:8px;cursor:pointer;background:${state.checkout.delivery_method === 'standard' ? 'var(--surface)' : '#FFF'};">
                  <div>
                    <input type="radio" name="delivMethod" value="standard" ${state.checkout.delivery_method === 'standard' ? 'checked' : ''} onchange="state.checkout.delivery_method='standard'; app.renderCheckoutView();" />
                    <strong>${escapeHtml(tc('standard_title'))}</strong>
                    <div style="font-size:0.8rem;color:var(--text-secondary);margin-inline-start:22px;">${escapeHtml(tc('standard_sub'))} (${escapeHtml(activeZone.estimated_days || '1–3 business days')})</div>
                  </div>
                  <strong dir="ltr" style="color:var(--brand-forest);">
                    ${state.cart.qualifies_for_free_shipping ? escapeHtml(tc('free_label')) : '₪' + Number(activeZone.standard_rate_ils || 29).toFixed(2)}
                  </strong>
                </label>

                ${activeZone.express_rate_ils !== null && activeZone.express_rate_ils !== undefined
        ? `<label style="display:flex;justify-content:space-between;align-items:center;padding:12px;border:2px solid ${state.checkout.delivery_method === 'express' ? 'var(--brand-forest)' : 'var(--border)'};border-radius:8px;cursor:pointer;background:${state.checkout.delivery_method === 'express' ? 'var(--surface)' : '#FFF'};">
                         <div>
                           <input type="radio" name="delivMethod" value="express" ${state.checkout.delivery_method === 'express' ? 'checked' : ''} onchange="state.checkout.delivery_method='express'; app.renderCheckoutView();" />
                           <strong>${escapeHtml(tc('express_title'))}</strong>
                           <div style="font-size:0.8rem;color:var(--text-secondary);margin-inline-start:22px;">${escapeHtml(tc('express_sub'))}</div>
                         </div>
                         <strong dir="ltr" style="color:var(--brand-forest);">₪${Number(activeZone.express_rate_ils).toFixed(2)}</strong>
                       </label>`
        : ''
      }

                <label style="display:flex;justify-content:space-between;align-items:center;padding:12px;border:2px solid ${state.checkout.delivery_method === 'locker' ? 'var(--brand-forest)' : 'var(--border)'};border-radius:8px;cursor:pointer;background:${state.checkout.delivery_method === 'locker' ? 'var(--surface)' : '#FFF'};">
                  <div>
                    <input type="radio" name="delivMethod" value="locker" ${state.checkout.delivery_method === 'locker' ? 'checked' : ''} onchange="state.checkout.delivery_method='locker'; app.renderCheckoutView();" />
                    <strong>${escapeHtml(tc('locker_title'))}</strong>
                    <div style="font-size:0.8rem;color:var(--text-secondary);margin-inline-start:22px;">${escapeHtml(tc('locker_sub'))}</div>
                  </div>
                  <strong dir="ltr" style="color:var(--brand-forest);">
                    ${state.cart.qualifies_for_free_shipping ? escapeHtml(tc('free_label')) : '₪' + Number(activeZone.locker_rate_ils || 19).toFixed(2)}
                  </strong>
                </label>
              </div>
            </div>

            <!-- STEP 6 & STEP 7: PAYMENT GATEWAY & TOKENIZED PROCESSING (Section 10) -->
            <div class="card-panel" id="checkoutStep67">
              <h3>${escapeHtml(tc('step67_heading'))}</h3>
              ${state.testMode?.enabled
        ? `<div id="checkoutTestModeBanner" style="background:#FEF3C7;border:1.5px solid #D97706;color:#92400E;padding:12px 14px;border-radius:8px;margin-bottom:14px;font-size:0.86rem;">
                       <strong>${escapeHtml(tc('test_banner_title'))}</strong> ${escapeHtml(tc('test_banner_body'))} <strong dir="ltr">${escapeHtml(state.testMode.order_email_override || 'errolbrodie@gmail.com')}</strong>.
                     </div>`
        : ''
      }
              <p style="font-size:0.82rem;color:var(--text-secondary);margin-top:0;">
                ${escapeHtml(tc('pci_note'))}
              </p>

              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;">
                ${[
        { id: 'credit_card', label: tc('pm_card') },
        { id: 'bit', label: tc('pm_bit') },
        { id: 'apple_pay', label: 'Apple Pay' },
        { id: 'google_pay', label: 'Google Pay' },
        { id: 'paypal', label: 'PayPal Express' }
      ]
        .map(
          (pm) => `
                    <button
                      type="button"
                      class="${state.checkout.payment_method === pm.id ? 'btn-primary' : 'btn-outline'}"
                      style="padding:10px;font-size:0.82rem;"
                      onclick="state.checkout.payment_method='${pm.id}'; app.renderCheckoutView();"
                    >
                      ${escapeHtml(pm.label)}
                    </button>
                  `
        )
        .join('')}
              </div>

              ${state.checkout.payment_method === 'credit_card'
        ? `<div style="background:var(--surface);padding:14px;border-radius:8px;border:1px solid var(--border);">
                       <div class="form-grid-2">
                         <div class="form-field">
                           <label for="chkCardholderName">${escapeHtml(tc('cardholder_label'))}</label>
                           <input type="text" id="chkCardholderName" value="${escapeHtml(state.checkout.cardholder_name)}" oninput="state.checkout.cardholder_name=this.value" placeholder="${escapeHtml(tc('cardholder_ph'))}" />
                         </div>
                         <div class="form-field">
                           <label for="chkCardLast4">${escapeHtml(tc('card_last4_label'))}</label>
                           <input type="text" id="chkCardLast4" maxlength="4" dir="ltr" value="${escapeHtml(state.checkout.card_last4)}" oninput="state.checkout.card_last4=this.value" placeholder="${state.testMode?.enabled ? '4242' : '4242'}" />
                         </div>
                         <div class="form-field">
                           <label for="chkCardExpiry">${escapeHtml(tc('card_expiry_label'))}</label>
                           <input type="text" id="chkCardExpiry" maxlength="5" dir="ltr" value="${escapeHtml(state.checkout.card_expiry)}" oninput="state.checkout.card_expiry=this.value" placeholder="MM/YY" />
                         </div>
                         <div class="form-field">
                           <label for="chkCardCvv">${escapeHtml(tc('card_cvv_label'))}</label>
                           <input type="text" id="chkCardCvv" maxlength="4" dir="ltr" value="${escapeHtml(state.checkout.card_cvv)}" oninput="state.checkout.card_cvv=this.value" placeholder="CVV" />
                         </div>
                         <div class="form-field">
                           <label>${escapeHtml(tc('installments_label'))}</label>
                           <select onchange="state.checkout.installments=this.value">
                             <option value="1" ${Number(state.checkout.installments || 1) === 1 ? 'selected' : ''}>${escapeHtml(tc('inst_1'))}</option>
                             <option value="2" ${Number(state.checkout.installments) === 2 ? 'selected' : ''}>${escapeHtml(tc('inst_2'))}</option>
                             <option value="3" ${Number(state.checkout.installments) === 3 ? 'selected' : ''}>${escapeHtml(tc('inst_3'))}</option>
                           </select>
                         </div>
                       </div>
                     </div>`
        : `<div style="background:#E8F6EE;padding:12px;border-radius:8px;font-size:0.86rem;color:var(--brand-forest);">
                       ${escapeHtml(tc('ready_alt_pay'))} <strong dir="ltr">${escapeHtml(state.checkout.payment_method.toUpperCase())}</strong>.
                     </div>`
      }

              <button
                type="submit"
                id="checkoutStepSubmit"
                class="btn-primary"
                style="width:100%;padding:15px;font-size:1.05rem;margin-top:16px;"
                ${state.cart.item_count === 0 || state.checkout.submitting ? 'disabled style="width:100%;padding:15px;background:#999;cursor:not-allowed;margin-top:16px;"' : ''}
              >
                ${state.checkout.submitting
        ? escapeHtml(tc('processing_order'))
        : `${escapeHtml(state.testMode?.enabled ? tc('confirm_test_pay') : tc('authorize_pay'))} (₪${Number(state.cart.total_ils).toFixed(2)}) ${escapeHtml(tc('place_order_suffix'))}`
      }
              </button>
            </div>
          </form>
        </div>

        <!-- Right Column: STEP 5 ORDER SUMMARY -->
        <aside>
          <div class="card-panel" id="checkoutStep5" style="position:sticky;top:96px;">
            <h3>${escapeHtml(tc('step5_heading'))}</h3>
            <div style="max-height:320px;overflow-y:auto;margin-bottom:14px;">
              ${(state.cart.items || [])
        .map(
          (it) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);font-size:0.85rem;">
                    <div style="display:flex;align-items:center;gap:8px;">
                      <img src="${escapeHtml(it.primary_image_url)}" alt="" style="width:42px;height:42px;border-radius:6px;object-fit:cover;" />
                      <div>
                        <div style="font-weight:700;">${escapeHtml(it.title)}</div>
                        <div style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml(tc('qty_label'))} ${it.quantity} × <span dir="ltr">₪${Number(it.unit_price_ils).toFixed(2)}</span></div>
                      </div>
                    </div>
                    <strong dir="ltr">₪${Number(it.line_total_ils).toFixed(2)}</strong>
                  </div>
                `
        )
        .join('')}
            </div>

            <div style="font-size:0.9rem;display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;">
                <span>${escapeHtml(tc('subtotal_label'))}</span>
                <strong dir="ltr">₪${Number(state.cart.subtotal_ils).toFixed(2)}</strong>
              </div>
              ${state.cart.discount_amount_ils > 0
        ? `<div style="display:flex;justify-content:space-between;color:var(--brand-red);">
                       <span>${escapeHtml(tc('promo_discount'))} (${escapeHtml(state.cart.discount_code)}):</span>
                       <strong dir="ltr">−₪${Number(state.cart.discount_amount_ils).toFixed(2)}</strong>
                     </div>`
        : ''
      }
              <div style="display:flex;justify-content:space-between;">
                <span>${escapeHtml(tc('delivery_label'))} (${escapeHtml(state.checkout.delivery_method.toUpperCase())}):</span>
                <strong dir="ltr">${state.cart.shipping_cost_ils === 0 ? escapeHtml(tc('free_label')) : '₪' + Number(state.cart.shipping_cost_ils).toFixed(2)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--text-secondary);">
                <span>${escapeHtml(tc('vat_label'))}</span>
                <span dir="ltr">₪${Number(state.cart.vat_included_ils || 0).toFixed(2)}</span>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:1.25rem;color:var(--brand-forest);border-top:2px solid var(--brand-gold);padding-top:10px;margin-top:6px;">
                <strong>${escapeHtml(tc('total_payable'))}</strong>
                <strong dir="ltr" style="font-family:var(--font-heading);">₪${Number(state.cart.total_ils).toFixed(2)}</strong>
              </div>
            </div>
          </div>
        </aside>
      </div>
    `;
  },

  jumpToCheckoutStep(stepIndex) {
    const targetIds = [
      'checkoutStep1',
      'checkoutStep2',
      'checkoutStep34',
      'checkoutStep34',
      'checkoutStep5',
      'checkoutStep67',
      'checkoutStep67',
      'checkoutStepSubmit',
      'checkoutStepSubmit'
    ];
    const targetId = targetIds[stepIndex] || 'checkoutStep1';
    const el = document.getElementById(targetId);
    if (!el) return;
    const headerEl = document.querySelector('.site-header');
    const headerOffset = headerEl ? headerEl.getBoundingClientRect().height + 16 : 96;
    const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerOffset);
    window.scrollTo({ top, behavior: 'smooth' });
  },

  SelectSavedAddressInCheckout(idx) {
    const addr = state.accountData.addresses[idx];
    if (!addr) return;
    const parts = (addr.recipient_name || '').split(' ');
    state.checkout.first_name = parts[0] || '';
    state.checkout.last_name = parts.slice(1).join(' ') || '';
    state.checkout.recipient_name = addr.recipient_name;
    state.checkout.phone = addr.phone;
    state.checkout.city = addr.city;
    state.checkout.zone_code = addr.zone_code;
    state.checkout.street_address = addr.street_address;
    state.checkout.apartment_floor = addr.apartment_floor;
    state.checkout.entrance_code = addr.entrance_code;
    state.checkout.postal_code = addr.postal_code || '6439602';
    state.checkout.delivery_notes = addr.delivery_notes;
    this.renderCheckoutView();
    showToast(`Selected saved address: ${addr.label}`);
  },

  async submitCheckoutOrder(e) {
    e.preventDefault();
    if (state.checkout.submitting) return;
    state.checkout.submitting = true;
    if (!state.checkout.pending_idempotency_key) {
      state.checkout.pending_idempotency_key = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    const submitBtn = document.getElementById('checkoutStepSubmit');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const fullName =
        String(
          state.checkout.recipient_name ||
          [state.checkout.first_name, state.checkout.last_name].filter(Boolean).join(' ') ||
          state.user?.full_name ||
          ''
        ).trim();
      const emailVal = String(state.checkout.email || state.user?.email || '').trim().toLowerCase();
      const phoneVal = String(state.checkout.phone || state.user?.phone || '').trim();
      const deliveryAddrLine = [
        [state.checkout.street_address, state.checkout.building_number].filter(Boolean).join(' '),
        state.checkout.apartment_floor || '',
        state.checkout.entrance_code ? `Code: ${state.checkout.entrance_code}` : '',
        state.checkout.postal_code || ''
      ]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .join(', ');

      // Route both Supabase Auth and guest checkout through the server completion API so that
      // public.orders, public.order_items, public.products (inventory), public.customers,
      // public.cart_items, and the confirmation email are all updated atomically via service_role.
      const isSbUser = this.isSupabaseAuthed();
      const safeCheckoutPayload = {
        customer_id: isSbUser ? state.user.id : null,
        items: isSbUser ? (state.cart?.items || []) : undefined,
        email: emailVal,
        customer_email: emailVal,
        recipient_name: fullName,
        phone: phoneVal,
        city: state.checkout.city,
        zone_code: state.checkout.zone_code,
        street_address: state.checkout.street_address,
        building_number: state.checkout.building_number,
        apartment_floor: state.checkout.apartment_floor,
        entrance_code: state.checkout.entrance_code,
        postal_code: state.checkout.postal_code,
        delivery_notes: state.checkout.delivery_notes,
        delivery_method: state.checkout.delivery_method,
        payment_method: state.checkout.payment_method,
        installments: state.checkout.installments,
        card_last4: String(state.checkout.card_last4 || '').replace(/\D/g, '').slice(-4),
        is_test_payment: Boolean(state.testMode?.enabled),
        simulate_decline: Boolean(state.checkout.simulate_decline),
        save_address: Boolean(state.checkout.save_address),
        expected_total_ils: state.cart?.total_ils,
        idempotency_key: state.checkout.pending_idempotency_key
      };

      const res = await apiFetch('/api/checkout/place-order', {
        method: 'POST',
        body: JSON.stringify(safeCheckoutPayload)
      });
      this.clearGuestCartStorage();
      state.checkout.pending_idempotency_key = '';
      state.checkout.submitting = false;
      state.cart = isSbUser ? this.buildHydratedCartFromRows([]) : res.cart;
      state.checkout.last_confirmed_order = res.order;
      const allData = await apiFetch('/api/products?limit=0&refresh=1');
      state.allProducts = allData.products || [];
      this.updateHeaderState();
      this.renderCartDrawer();
      this.renderHomepageSections();
      this.renderProductGrid();
      this.renderCheckoutView();
      showToast(res.message);
    } catch (err) {
      state.checkout.submitting = false;
      if (err && err.status === 409 && err.data && err.data.code === 'PRICE_CHANGED' && err.data.cart) {
        state.checkout.pending_idempotency_key = '';
        state.cart = err.data.cart;
        this.updateHeaderState();
        this.renderCartDrawer();
        this.renderCheckoutView();
        const changes = Array.isArray(err.data.price_changes) ? err.data.price_changes : [];
        const details = changes
          .map((c) => `${c.title}: ₪${Number(c.previous_price_ils).toFixed(2)} → ₪${Number(c.current_price_ils).toFixed(2)}`)
          .join(' | ');
        const notice = details
          ? `Price updated in your basket (${details}). New total: ₪${Number(state.cart.total_ils).toFixed(2)}. Please review and submit again to confirm payment.`
          : err.message;
        showToast(notice);
        return;
      }
      if (submitBtn) submitBtn.disabled = false;
      showToast(err.message);
    }
  },

  // =========================================================================
  // CUSTOMER ACCOUNT PORTAL VIEW (Profile, Addresses, Order History & Tracking)
  // =========================================================================
  getOrderStatusBadgeStyle(status) {
    const s = String(status || 'pending').toLowerCase();
    const styles = {
      pending: 'background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;',
      paid: 'background:#DBEAFE;color:#1E40AF;border:1px solid #3B82F6;',
      preparing: 'background:#EDE9FE;color:#5B21B6;border:1px solid #8B5CF6;',
      out_for_delivery: 'background:#FFEDD5;color:#9A3412;border:1px solid #F97316;',
      delivered: 'background:#DCFCE7;color:#166534;border:1px solid #22C55E;',
      cancelled: 'background:#FEE2E2;color:#991B1B;border:1px solid #EF4444;',
      confirmed: 'background:#DCFCE7;color:#166534;border:1px solid #22C55E;'
    };
    return styles[s] || 'background:#F3F4F6;color:#374151;border:1px solid #D1D5DB;';
  },

  formatOrderStatusLabel(status) {
    const key = `status_${String(status || 'pending').toLowerCase().replace(/\s+/g, '_')}`;
    const translated = ta(key);
    if (translated && translated !== key) return translated;
    return String(status || 'pending')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  },

  async reorderOrder(orderNumber) {
    const ord = (state.accountData?.orders || []).find(
      (o) => String(o.order_number) === String(orderNumber)
    );
    const items = ord?.items || ord?.order_items || [];
    if (!ord || items.length === 0) {
      showToast('No items found to reorder for this order.');
      return;
    }
    try {
      let addedCount = 0;
      for (const it of items) {
        const pid = it.product_id;
        if (!pid) continue;
        await this.addToCart(pid, it.variant_code || 'single', Math.max(1, parseInt(it.quantity || 1, 10)));
        addedCount += 1;
      }
      if (addedCount > 0) {
        showToast(`Added ${addedCount} item(s) from ${ord.order_number} to your basket!`);
        this.toggleCartDrawer(true);
      }
    } catch (err) {
      showToast(err.message || 'Could not reorder items.');
    }
  },

  async loadAndRenderAccountView() {
    const container = document.getElementById('view-account');
    if (!container) return;
    if (!state.user) {
      this.openAuthModal('login');
      this.switchView('storefront');
      return;
    }

    try {
      if (this.isSupabaseAuthed()) {
        const [{ data: profile }, { data: sbOrders }] = await Promise.all([
          state.sbClient
            .from('customers')
            .select('id, full_name, email, phone, default_address, city, postal_code, delivery_notes, role')
            .eq('id', state.user.id)
            .maybeSingle(),
          state.sbClient
            .from('orders')
            .select('*, order_items(*)')
            .eq('customer_id', state.user.id)
            .order('created_at', { ascending: false })
        ]);
        if (profile) {
          state.user = { ...profile, auth_provider: 'supabase' };
        }
        state.accountData.addresses = [];
        state.accountData.orders = (sbOrders || []).map((o) => {
          const items = (o.order_items || []).map((it) => ({
            ...it,
            title: it.product_name,
            unit_price_ils: Number(it.unit_price || 0),
            line_total_ils: Number(it.line_total ?? Number(it.unit_price || 0) * Number(it.quantity || 1)),
            variant_label: 'Single Pack'
          }));
          return {
            ...o,
            total_ils: Number(o.total_amount || 0),
            subtotal_ils: Number(o.subtotal || 0),
            shipping_cost_ils: Number(o.delivery_fee || 0),
            vat_included_ils: Number((Number(o.total_amount || 0) - Number(o.total_amount || 0) / 1.18).toFixed(2)),
            tax_invoice_number: o.order_number,
            tracking_number: o.order_number,
            carrier_name: 'Dinu Market Delivery (Israel)',
            shipping_address: {
              recipient_name: o.customer_name,
              phone: o.customer_phone,
              street_address: o.delivery_address,
              city: o.city || '',
              delivery_notes: o.delivery_notes || ''
            },
            items,
            order_items: items,
            tracking_history: [
              {
                status: `Order Status: ${this.formatOrderStatusLabel(o.status)}`,
                location: 'Dinu Market Israel',
                timestamp: o.updated_at || o.created_at
              }
            ]
          };
        });
      } else {
        const data = await apiFetch('/api/account');
        state.user = data.user;
        state.accountData.addresses = data.addresses || [];
        state.accountData.orders = data.orders || [];
      }

      const isHe = state.lang === 'he';
      container.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 style="margin:0;">${escapeHtml(ta('page_title'))} ${escapeHtml(state.user.full_name)}</h2>
            <div style="font-size:0.86rem;color:var(--text-secondary);">${escapeHtml(ta('email'))}: <span dir="ltr">${escapeHtml(state.user.email)}</span> • ${escapeHtml(ta('role'))}: ${escapeHtml(state.user.role)}</div>
          </div>
          <div style="display:flex;gap:10px;">
            <button type="button" class="btn-outline" onclick="app.switchView('storefront')">${escapeHtml(ta('continue_shopping'))}</button>
            <button type="button" class="btn-red" onclick="app.logout()">${escapeHtml(ta('sign_out'))}</button>
          </div>
        </div>

        <div class="form-grid-2" style="align-items:start;">
          <!-- Profile & Saved Delivery Details (public.customers) -->
          <div>
            <div class="card-panel">
              <h3>${escapeHtml(ta('profile_heading'))}</h3>
              <form onsubmit="app.saveAccountProfile(event)">
                <div class="form-field">
                  <label for="accFullName">${escapeHtml(ta('full_name'))}</label>
                  <input type="text" id="accFullName" value="${escapeHtml(state.user.full_name || '')}" required />
                </div>
                <div class="form-field">
                  <label for="accPhone">${escapeHtml(ta('mobile_phone'))}</label>
                  <input type="tel" id="accPhone" dir="ltr" value="${escapeHtml(state.user.phone || '')}" placeholder="05X-XXXXXXX" />
                </div>
                <div class="form-field">
                  <label for="accDefaultAddress">${escapeHtml(ta('default_address'))}</label>
                  <input type="text" id="accDefaultAddress" value="${escapeHtml(state.user.default_address || '')}" placeholder="${escapeHtml(ta('default_address_ph'))}" />
                </div>
                <div class="form-grid-2">
                  <div class="form-field">
                    <label for="accCity">${escapeHtml(ta('city'))}</label>
                    <input type="text" id="accCity" value="${escapeHtml(state.user.city || '')}" placeholder="Tel Aviv-Yafo" />
                  </div>
                  <div class="form-field">
                    <label for="accPostalCode">${escapeHtml(ta('postal_code'))}</label>
                    <input type="text" id="accPostalCode" dir="ltr" value="${escapeHtml(state.user.postal_code || '')}" placeholder="6439602" />
                  </div>
                </div>
                <div class="form-field">
                  <label for="accDeliveryNotes">${escapeHtml(ta('delivery_notes'))}</label>
                  <input type="text" id="accDeliveryNotes" value="${escapeHtml(state.user.delivery_notes || '')}" placeholder="${escapeHtml(ta('delivery_notes_ph'))}" />
                </div>
                <div class="form-field">
                  <label for="accNewPass">${escapeHtml(ta('change_password'))}</label>
                  <input type="password" id="accNewPass" minlength="8" placeholder="${escapeHtml(ta('new_password_ph'))}" />
                </div>
                <label class="filter-check-row" style="margin-bottom:12px;">
                  <input type="checkbox" id="accMarketing" ${state.user.marketing_opt_in ? 'checked' : ''} />
                  <span>${escapeHtml(ta('marketing_opt_in'))}</span>
                </label>
                <button type="submit" class="btn-primary">${escapeHtml(ta('save_profile'))}</button>
              </form>
            </div>

            <div class="card-panel">
              <h3>${escapeHtml(ta('saved_addresses'))} (${state.accountData.addresses.length})</h3>
              ${state.accountData.addresses
          .map(
            (a) => `
                  <div style="background:var(--surface);padding:12px;border-radius:8px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
                    <div style="font-size:0.86rem;">
                      <strong>${escapeHtml(a.label)} - ${escapeHtml(a.recipient_name)}</strong> (${escapeHtml(a.zone_code)})<br/>
                      ${escapeHtml(a.street_address)}, ${escapeHtml(a.apartment_floor || '')}, ${escapeHtml(a.city)} • <span dir="ltr">${escapeHtml(a.phone)}</span>
                    </div>
                    <button type="button" style="background:none;border:none;color:var(--brand-red);cursor:pointer;font-weight:700;" onclick="app.deleteSavedAddress('${escapeHtml(a.id)}')">${escapeHtml(ta('delete_btn'))}</button>
                  </div>
                `
          )
          .join('')}

              <form onsubmit="app.addAccountAddress(event)" style="border-top:1px solid var(--border);padding-top:12px;margin-top:12px;">
                <h4>${escapeHtml(ta('add_new_address'))}</h4>
                <div class="form-grid-2">
                  <div class="form-field"><label>${escapeHtml(ta('addr_label'))}</label><input type="text" id="newAddrLabel" value="${escapeHtml(ta('addr_label_default'))}" required /></div>
                  <div class="form-field">
                    <label>${escapeHtml(ta('delivery_zone'))}</label>
                    <select id="newAddrZone">
                      ${state.shippingZones.map((z) => `<option value="${escapeHtml(z.zone_code)}">${escapeHtml(isHe && z.name_he ? z.name_he : z.name_en)}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="form-grid-2">
                  <div class="form-field"><label>${escapeHtml(ta('city_req'))}</label><input type="text" id="newAddrCity" required placeholder="Tel Aviv" /></div>
                  <div class="form-field"><label>${escapeHtml(ta('street_req'))}</label><input type="text" id="newAddrStreet" required placeholder="Herzl St 45" /></div>
                </div>
                <div class="form-grid-2">
                  <div class="form-field"><label>${escapeHtml(ta('floor_apt'))}</label><input type="text" id="newAddrApt" placeholder="${escapeHtml(ta('floor_apt_ph'))}" /></div>
                  <div class="form-field"><label>${escapeHtml(ta('phone_req'))}</label><input type="tel" id="newAddrPhone" dir="ltr" value="${escapeHtml(state.user.phone || '')}" required /></div>
                </div>
                <button type="submit" class="btn-outline">${escapeHtml(ta('save_new_address'))}</button>
              </form>
            </div>
          </div>

          <!-- Order History & Live Order Tracking -->
          <div>
            <div class="card-panel">
              <h3>${escapeHtml(ta('order_history'))} (${state.accountData.orders.length})</h3>
              ${state.accountData.orders.length === 0
          ? `<p style="color:var(--text-secondary);font-size:0.9rem;">${escapeHtml(ta('no_orders'))}</p>`
          : state.accountData.orders
            .map(
              (o) => `
                        <div
                          class="account-order-card"
                          role="button"
                          tabindex="0"
                          aria-label="View details for order ${escapeHtml(o.order_number)}"
                          onclick="app.openOrderDetailsModal('${escapeHtml(String(o.order_number))}')"
                          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();app.openOrderDetailsModal('${escapeHtml(String(o.order_number))}');}"
                        >
                          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:8px;margin-bottom:10px;gap:8px;flex-wrap:wrap;">
                            <div>
                              <strong style="color:var(--brand-forest);font-size:0.96rem;" dir="ltr">${escapeHtml(o.order_number)}</strong>
                              <span style="font-size:0.78rem;color:var(--text-secondary);margin-inline-start:8px;">${new Date(o.created_at).toLocaleDateString()}</span>
                            </div>
                            <span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:0.74rem;font-weight:800;${this.getOrderStatusBadgeStyle(o.status)}">${escapeHtml(this.formatOrderStatusLabel(o.status))}</span>
                          </div>
                          <div style="font-size:0.84rem;margin-bottom:8px;">
                            <strong>${escapeHtml(ta('total'))}:</strong> <span dir="ltr">₪${Number(o.total_ils ?? o.total_amount ?? 0).toFixed(2)}</span> • <strong>${escapeHtml(ta('payment'))}:</strong> ${escapeHtml(this.formatOrderStatusLabel(o.payment_status || 'unpaid'))}
                          </div>
                          ${(o.items || o.order_items || []).length > 0
                  ? `<ul style="margin:0 0 10px;padding-inline-start:18px;font-size:0.8rem;color:var(--text-secondary);">
                                   ${(o.items || o.order_items || [])
                    .slice(0, 5)
                    .map(
                      (it) =>
                        `<li>${escapeHtml(it.product_name || it.title || '')} × ${it.quantity} — <span dir="ltr">₪${Number(it.line_total_ils ?? it.line_total ?? Number(it.unit_price_ils ?? it.unit_price ?? 0) * Number(it.quantity || 1)).toFixed(2)}</span></li>`
                    )
                    .join('')}
                                 </ul>`
                  : ''
                }
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap;">
                            <button
                              type="button"
                              class="btn-outline"
                              style="padding:5px 12px;font-size:0.78rem;"
                              onclick="event.stopPropagation(); app.reorderOrder('${escapeHtml(String(o.order_number))}')"
                            >${escapeHtml(ta('reorder_items'))}</button>
                            <span style="font-size:0.8rem;font-weight:700;color:var(--dm-green);">
                              ${escapeHtml(ta('view_order_details'))}
                            </span>
                          </div>
                        </div>
                      `
            )
            .join('')
        }
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      showToast(err.message);
    }
  },

  openOrderDetailsModal(orderNumber) {
    const ord = (state.accountData?.orders || []).find(
      (o) => String(o.order_number) === String(orderNumber)
    );
    if (!ord) {
      showToast('Order details could not be found.');
      return;
    }
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) return;

    const addr = ord.shipping_address || {};
    const addressLine = [
      [addr.street_address, addr.building_number].filter(Boolean).join(' '),
      addr.apartment_floor,
      [addr.city, addr.postal_code].filter(Boolean).join(' ')
    ]
      .filter(Boolean)
      .join(', ');

    const itemsRows = (ord.items || [])
      .map(
        (it) => `
        <tr>
          <td><strong>${escapeHtml(it.title || 'Product')}</strong></td>
          <td>${escapeHtml(it.variant_label || 'Single Pack')}</td>
          <td style="text-align:center;">${Number(it.quantity || 1)}</td>
          <td dir="ltr" style="text-align:right;">₪${Number(it.unit_price_ils || 0).toFixed(2)}</td>
          <td dir="ltr" style="text-align:right;"><strong>₪${Number(it.line_total_ils || 0).toFixed(2)}</strong></td>
        </tr>
      `
      )
      .join('');

    const trackingRows = (ord.tracking_history || [])
      .map(
        (th) => `
        <li style="margin-bottom:4px;">
          <strong>${escapeHtml(th.status || '')}</strong>
          ${th.location ? ` — <em>${escapeHtml(th.location)}</em>` : ''}
          ${th.timestamp ? ` <span style="font-size:0.76rem;color:var(--text-secondary);">(${new Date(th.timestamp).toLocaleString()})</span>` : ''}
        </li>
      `
      )
      .join('');

    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.closeGenericModal()" aria-label="Close">×</button>
      <div style="padding-right:34px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;border-bottom:1.5px solid var(--dm-line);padding-bottom:12px;margin-bottom:14px;">
          <div>
            <span class="badge-authentic">${escapeHtml(String(ord.status || 'CONFIRMED').toUpperCase())}</span>
            <h3 style="margin:6px 0 2px;">Order ${escapeHtml(ord.order_number)}</h3>
            <div style="font-size:0.82rem;color:var(--text-secondary);">
              Placed on ${new Date(ord.created_at).toLocaleString()} • Tax Invoice: <strong>${escapeHtml(ord.tax_invoice_number || '—')}</strong>
              ${ord.transaction_ref ? ` • Ref: <strong>${escapeHtml(ord.transaction_ref)}</strong>` : ''}
            </div>
          </div>
        </div>

        <div class="form-grid-2" style="margin-bottom:16px;">
          <div style="background:var(--dm-cream);padding:12px;border-radius:10px;font-size:0.84rem;line-height:1.55;">
            <strong style="display:block;margin-bottom:4px;color:var(--dm-green);">Delivery &amp; Tracking</strong>
            <div><strong>Recipient:</strong> ${escapeHtml(addr.recipient_name || ord.customer_name || '')} ${addr.phone || ord.customer_phone ? `(${escapeHtml(addr.phone || ord.customer_phone)})` : ''}</div>
            ${addressLine ? `<div><strong>Address:</strong> ${escapeHtml(addressLine)}</div>` : ''}
            <div><strong>Carrier:</strong> ${escapeHtml(ord.carrier_name || 'HFD Courier Israel')}</div>
            <div><strong>Tracking #:</strong> <code dir="ltr">${escapeHtml(ord.tracking_number || '—')}</code></div>
          </div>
          <div style="background:var(--dm-cream);padding:12px;border-radius:10px;font-size:0.84rem;line-height:1.55;">
            <strong style="display:block;margin-bottom:4px;color:var(--dm-green);">Payment Summary</strong>
            <div><strong>Method:</strong> ${escapeHtml(String(ord.payment_method || 'card').toUpperCase())} ${ord.card_last4 ? `(•••• ${escapeHtml(ord.card_last4)})` : ''}</div>
            <div><strong>Subtotal:</strong> <span dir="ltr">₪${Number(ord.subtotal_ils || 0).toFixed(2)}</span></div>
            ${Number(ord.discount_amount_ils || 0) > 0 ? `<div style="color:var(--brand-red);"><strong>Discount:</strong> <span dir="ltr">−₪${Number(ord.discount_amount_ils).toFixed(2)}</span></div>` : ''}
            <div><strong>Delivery:</strong> <span dir="ltr">${Number(ord.shipping_cost_ils || 0) === 0 ? 'FREE (₪0.00)' : '₪' + Number(ord.shipping_cost_ils).toFixed(2)}</span></div>
            <div><strong>VAT (18% incl.):</strong> <span dir="ltr">₪${Number(ord.vat_included_ils || 0).toFixed(2)}</span></div>
            <div style="margin-top:4px;font-size:0.98rem;color:var(--brand-forest);"><strong>Total Paid:</strong> <strong dir="ltr">₪${Number(ord.total_ils || 0).toFixed(2)}</strong></div>
          </div>
        </div>

        <h4 style="margin:0 0 8px;">Ordered Items (${(ord.items || []).length})</h4>
        <div style="overflow-x:auto;margin-bottom:16px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Pack</th>
                <th style="text-align:center;">Qty</th>
                <th style="text-align:right;">Unit Price</th>
                <th style="text-align:right;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows || '<tr><td colspan="5" style="text-align:center;color:var(--text-secondary);">No item breakdown recorded.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div style="background:var(--surface);padding:10px 12px;border-radius:10px;font-size:0.82rem;margin-bottom:18px;">
          <strong>Live Tracking Timeline:</strong>
          <ul style="margin:6px 0 0;padding-left:18px;">
            ${trackingRows || '<li>Order confirmed</li>'}
          </ul>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn-outline" onclick="window.print()">Print Receipt</button>
          <button type="button" class="btn-outline" onclick="app.closeGenericModal(); app.reorderPastOrder('${escapeHtml(String(ord.order_number))}');">Reorder Items</button>
          <button type="button" class="btn-primary" onclick="app.closeGenericModal()">Close</button>
        </div>
      </div>
    `;
    bd.style.display = 'flex';
  },

  async saveAccountProfile(e) {
    e.preventDefault();
    try {
      const full_name = document.getElementById('accFullName').value.trim();
      const phone = document.getElementById('accPhone').value.trim();
      const default_address = (document.getElementById('accDefaultAddress')?.value || '').trim();
      const city = (document.getElementById('accCity')?.value || '').trim();
      const postal_code = (document.getElementById('accPostalCode')?.value || '').trim();
      const delivery_notes = (document.getElementById('accDeliveryNotes')?.value || '').trim();
      const new_password = document.getElementById('accNewPass').value || undefined;
      const marketing_opt_in = document.getElementById('accMarketing').checked;

      if (this.isSupabaseAuthed()) {
        const { data, error } = await state.sbClient
          .from('customers')
          .upsert(
            {
              id: state.user.id,
              full_name,
              email: state.user.email,
              phone: phone || null,
              default_address: default_address || null,
              city: city || null,
              postal_code: postal_code || null,
              delivery_notes: delivery_notes || null,
              role: state.user.role || 'customer',
              updated_at: new Date().toISOString()
            },
            { onConflict: 'id' }
          )
          .select('id, full_name, email, phone, default_address, city, postal_code, delivery_notes, role')
          .single();

        if (error) throw new Error(error.message);

        if (new_password) {
          const { error: pwErr } = await state.sbClient.auth.updateUser({ password: new_password });
          if (pwErr) throw new Error(pwErr.message);
        }

        state.user = { ...data, auth_provider: 'supabase' };
        state.checkout.recipient_name = full_name;
        state.checkout.phone = phone;
        state.checkout.street_address = default_address;
        state.checkout.city = city || state.checkout.city;
        state.checkout.postal_code = postal_code;
        state.checkout.delivery_notes = delivery_notes;

        this.updateHeaderState();
        showToast('Profile and delivery details saved to Supabase!');
        return;
      }

      const res = await apiFetch('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name,
          phone,
          new_password,
          marketing_opt_in
        })
      });
      state.user = res.user;
      this.updateHeaderState();
      showToast(res.message);
    } catch (err) {
      showToast(err.message);
    }
  },

  async addAccountAddress(e) {
    e.preventDefault();
    try {
      await apiFetch('/api/account/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: document.getElementById('newAddrLabel').value,
          zone_code: document.getElementById('newAddrZone').value,
          city: document.getElementById('newAddrCity').value,
          street_address: document.getElementById('newAddrStreet').value,
          apartment_floor: document.getElementById('newAddrApt').value,
          phone: document.getElementById('newAddrPhone').value,
          is_default: true
        })
      });
      showToast('Address added!');
      this.loadAndRenderAccountView();
    } catch (err) {
      showToast(err.message);
    }
  },

  async deleteSavedAddress(id) {
    try {
      await apiFetch(`/api/account/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' });
      this.loadAndRenderAccountView();
    } catch (err) {
      showToast(err.message);
    }
  },

  // =========================================================================
  // SECTION 13 & 16: SUPABASE ADMINISTRATION & MANAGEMENT DASHBOARD VIEW
  // =========================================================================
  async loadAndRenderAdminView({ preserveAddForm = null } = {}) {
    const container = document.getElementById('view-admin');
    if (!container) return;

    const formIsOpen = Boolean(state.adminProductFormMode || state.adminAddProductOpen);
    const shouldPreserve = preserveAddForm === null ? formIsOpen : Boolean(preserveAddForm);
    if (!shouldPreserve) {
      state.adminAddProductOpen = false;
      state.adminProductFormMode = null;
      state.adminEditingProductId = null;
      state.adminProductSnapshot = null;
      this.resetAdminNewProductState();
    }

    try {
      let data = null;
      try {
        data = await apiFetch('/api/admin/overview');
      } catch (overviewErr) {
        if (this.isSupabaseAuthed() && state.user?.role === 'admin') {
          const { data: sbOrders, error: ordErr } = await state.sbClient
            .from('orders')
            .select('*, order_items(*)')
            .order('created_at', { ascending: false });
          if (ordErr) throw new Error(ordErr.message);
          const allOrders = (sbOrders || []).map((o) => ({
            ...o,
            total_ils: Number(o.total_amount || 0),
            items: (o.order_items || []).map((it) => ({
              ...it,
              title: it.product_name,
              unit_price_ils: Number(it.unit_price || 0)
            }))
          }));
          const paidRev = allOrders
            .filter((o) => String(o.payment_status || '').toLowerCase() === 'paid')
            .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
          data = {
            kpis: {
              total_revenue_ils: Number(paidRev.toFixed(2)),
              total_orders: allOrders.length,
              total_customers: 0,
              low_stock_products: (state.allProducts || []).filter((p) => Number(p.stock_quantity || 0) <= 5).length,
              active_products: (state.allProducts || []).length
            },
            products: state.allProducts || [],
            orders: allOrders,
            customers: [],
            discounts: [],
            shipping_zones: state.shippingZones || [],
            banners: [],
            audit_logs: []
          };
        } else {
          throw overviewErr;
        }
      }
      state.adminData = data;
      // Clear selection only if the selected product no longer exists in the catalogue
      if (state.adminSelectedProductId) {
        const stillExists = (data.products || []).some(
          (p) => String(p.id) === String(state.adminSelectedProductId) && p.status !== 'archived'
        );
        if (!stillExists) {
          state.adminSelectedProductId = null;
        }
      }
      this.renderAdminViewFromData(data);
    } catch (err) {
      showToast(err.message);
    }
  },

  formatDecimal2(val, fallback = '0.00') {
    if (val === '' || val === null || val === undefined) return fallback;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return fallback;
    return num.toFixed(2);
  },

  formatAdminFormDecimal(field, inputEl) {
    const raw = String(inputEl ? inputEl.value : state.adminNewProduct[field] ?? '').trim();
    if (raw === '') {
      state.adminNewProduct[field] = '0.00';
      if (inputEl) inputEl.value = '0.00';
      return;
    }
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      const formatted = num.toFixed(2);
      state.adminNewProduct[field] = formatted;
      if (inputEl) inputEl.value = formatted;
    }
  },

  formatAdminRowFieldDecimal(id, field, inputEl) {
    const raw = String(inputEl ? inputEl.value : '').trim();
    if (raw === '') {
      if (field === 'special_price_ils') {
        this.onAdminRowFieldInput(id, field, '');
      }
      return;
    }
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      const formatted = field === 'special_price_ils' && num === 0 ? '' : num.toFixed(2);
      if (inputEl) inputEl.value = formatted;
      this.onAdminRowFieldInput(id, field, formatted);
    }
  },

  formatInteger(val, fallback = '0') {
    if (val === '' || val === null || val === undefined) return fallback;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return fallback;
    return String(Math.round(num));
  },

  formatAdminFormInteger(field, inputEl) {
    const raw = String(inputEl ? inputEl.value : state.adminNewProduct[field] ?? '').trim();
    if (raw === '') {
      state.adminNewProduct[field] = '0';
      if (inputEl) inputEl.value = '0';
      return;
    }
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      const formatted = String(Math.round(num));
      state.adminNewProduct[field] = formatted;
      if (inputEl) inputEl.value = formatted;
    }
  },

  formatAdminRowFieldInteger(id, field, inputEl) {
    const raw = String(inputEl ? inputEl.value : '').trim();
    if (raw === '') return;
    const num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      const formatted = String(Math.round(num));
      if (inputEl) inputEl.value = formatted;
      this.onAdminRowFieldInput(id, field, formatted);
    }
  },

  resetAdminNewProductState() {
    state.adminNewProduct = {
      barcode: '',
      barcodeVerified: false,
      verifying: false,
      loading: false,
      product_name: '',
      category: '',
      country_of_origin: '',
      barcode_country: '',
      countrySelectMode: '',
      worldCountryQuery: '',
      supplier: '',
      price: '0.00',
      cost: '0.00',
      items_in_stock: '0',
      volume_weight: '',
      image_link: '',
      existing_image_url: '',
      image_data_url: '',
      image_file_name: '',
      remove_image: false,
      ingredients: '',
      sources: [],
      unverified_fields: [],
      ai_notice: '',
      error_message: '',
      saving: false
    };
  },

  captureAdminProductSnapshot() {
    const np = state.adminNewProduct;
    return {
      barcode: String(np.barcode || '').trim(),
      product_name: String(np.product_name || '').trim(),
      category: String(np.category || '').trim(),
      country_of_origin: String(np.country_of_origin || '').trim(),
      supplier: String(np.supplier || '').trim(),
      price: String(np.price ?? '0'),
      cost: String(np.cost ?? '0'),
      items_in_stock: String(np.items_in_stock ?? '0'),
      volume_weight: String(np.volume_weight || '').trim(),
      image_link: String(np.image_link || '').trim(),
      image_data_url: String(np.image_data_url || ''),
      remove_image: Boolean(np.remove_image),
      ingredients: String(np.ingredients || '').trim()
    };
  },

  hasUnsavedAdminProductChanges() {
    const current = this.captureAdminProductSnapshot();
    if (state.adminProductFormMode === 'edit' && state.adminProductSnapshot) {
      const snap = state.adminProductSnapshot;
      return Object.keys(snap).some((k) => snap[k] !== current[k]);
    }
    // In add mode, check whether any non-barcode product details were entered
    return Boolean(
      current.product_name ||
      current.category ||
      current.country_of_origin ||
      current.supplier ||
      current.ingredients ||
      current.image_data_url ||
      current.image_link ||
      (current.price !== '0' && current.price !== '') ||
      (current.cost !== '0' && current.cost !== '') ||
      (current.items_in_stock !== '0' && current.items_in_stock !== '')
    );
  },

  showAdminPopup(message, onOk = null) {
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) {
      window.alert(message);
      if (typeof onOk === 'function') onOk();
      return;
    }
    this._adminPopupCallback = typeof onOk === 'function' ? onOk : null;
    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.closeAdminPopup()" aria-label="Close">×</button>
      <div style="text-align:center;padding:18px 12px 10px;">
        <h3 style="margin:0 0 18px;font-size:1.35rem;color:var(--dm-ink);">${escapeHtml(message)}</h3>
        <button type="button" id="adminPopupOkBtn" class="btn-primary" style="min-width:120px;" onclick="app.closeAdminPopup()">OK</button>
      </div>
    `;
    bd.style.display = 'flex';
    setTimeout(() => document.getElementById('adminPopupOkBtn')?.focus(), 30);
  },

  closeAdminPopup() {
    this.closeGenericModal();
    const cb = this._adminPopupCallback;
    this._adminPopupCallback = null;
    if (typeof cb === 'function') cb();
  },

  showAdminConfirmDialog({ title = '', message = '', yesLabel = 'Yes', noLabel = 'No', onYes = null, onNo = null }) {
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) {
      if (window.confirm(message)) {
        if (typeof onYes === 'function') onYes();
      } else if (typeof onNo === 'function') {
        onNo();
      }
      return;
    }
    this._adminConfirmYes = typeof onYes === 'function' ? onYes : null;
    this._adminConfirmNo = typeof onNo === 'function' ? onNo : null;
    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.handleAdminConfirmResponse(false)" aria-label="Close">×</button>
      <div style="padding:14px 10px 8px;">
        ${title ? `<h3 style="margin:0 0 10px;font-size:1.25rem;color:var(--dm-ink);">${escapeHtml(title)}</h3>` : ''}
        <p style="margin:0 0 20px;color:var(--dm-ink);font-size:0.98rem;line-height:1.5;">${escapeHtml(message)}</p>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" id="adminConfirmNoBtn" class="btn-outline" style="min-width:96px;" onclick="app.handleAdminConfirmResponse(false)">${escapeHtml(noLabel)}</button>
          <button type="button" id="adminConfirmYesBtn" class="btn-primary" style="min-width:96px;" onclick="app.handleAdminConfirmResponse(true)">${escapeHtml(yesLabel)}</button>
        </div>
      </div>
    `;
    bd.style.display = 'flex';
    setTimeout(() => document.getElementById('adminConfirmNoBtn')?.focus(), 30);
  },

  handleAdminConfirmResponse(confirmed) {
    this.closeGenericModal();
    const yesCb = this._adminConfirmYes;
    const noCb = this._adminConfirmNo;
    this._adminConfirmYes = null;
    this._adminConfirmNo = null;
    if (confirmed && typeof yesCb === 'function') {
      yesCb();
    } else if (!confirmed && typeof noCb === 'function') {
      noCb();
    }
  },

  showDuplicateProductModal(existingProduct) {
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content || !existingProduct) return;

    this._pendingDuplicateProduct = existingProduct;
    const imgSrc = existingProduct.has_placeholder_image ? '' : existingProduct.primary_image_url || '';
    const displayName = existingProduct.product_name || existingProduct.title || 'Unnamed Product';
    const displayBarcode = existingProduct.barcode || existingProduct.barcode_ean || '';
    const displayBrand = existingProduct.brand || existingProduct.supplier || existingProduct.vendor_brand || '';
    const displayCountry = existingProduct.country_of_origin || existingProduct.raw_country || '';

    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.declineEditDuplicateProduct()" aria-label="Close">×</button>
      <div class="admin-duplicate-modal">
        <h3 style="margin:0 0 10px;font-size:1.3rem;color:var(--dm-ink);">Duplicate Product Detected</h3>
        <p style="margin:0 0 16px;font-size:0.96rem;color:var(--dm-text-2);line-height:1.5;">
          A product with this barcode already exists in the product database. Would you like to edit the existing product?
        </p>

        <div class="admin-duplicate-preview-card">
          ${imgSrc
        ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(displayName)}" class="admin-duplicate-preview-img" />`
        : `<div class="admin-duplicate-preview-img admin-duplicate-preview-placeholder">No Image</div>`
      }
          <div class="admin-duplicate-preview-meta">
            <div style="font-weight:800;font-size:1rem;color:var(--dm-ink);margin-bottom:6px;">${escapeHtml(displayName)}</div>
            ${displayBarcode ? `<div><strong>Barcode:</strong> <code dir="ltr">${escapeHtml(displayBarcode)}</code></div>` : ''}
            ${displayBrand ? `<div><strong>Brand:</strong> ${escapeHtml(displayBrand)}</div>` : ''}
            ${displayCountry ? `<div><strong>Country of Origin:</strong> ${escapeHtml(displayCountry)}</div>` : ''}
          </div>
        </div>

        <div class="admin-duplicate-modal-actions">
          <button type="button" id="adminDuplicateNoBtn" class="btn-outline" style="min-width:104px;" onclick="app.declineEditDuplicateProduct()">No</button>
          <button type="button" id="adminDuplicateYesBtn" class="btn-primary" style="min-width:104px;" onclick="app.confirmEditDuplicateProduct()">Yes</button>
        </div>
      </div>
    `;
    bd.style.display = 'flex';
    setTimeout(() => document.getElementById('adminDuplicateYesBtn')?.focus(), 30);
  },

  confirmEditDuplicateProduct() {
    const existing = this._pendingDuplicateProduct;
    this._pendingDuplicateProduct = null;
    this.closeGenericModal();
    if (!existing || !existing.id) return;

    const proceedToEdit = () => {
      state.adminSelectedProductId = String(existing.id);
      this.openEditProductSection(existing.id);
    };

    if (state.adminProductFormMode === 'add' && this.hasUnsavedAdminProductChanges()) {
      this.showAdminConfirmDialog({
        title: 'Discard Unsaved Data?',
        message: 'You have unsaved changes in the Add Product form. Are you sure you want to discard them and edit the existing product?',
        yesLabel: 'Yes',
        noLabel: 'No',
        onYes: proceedToEdit,
        onNo: () => {
          // Stay in Add Product mode and clear only the duplicate barcode
          state.adminNewProduct.barcode = '';
          state.adminNewProduct.barcodeVerified = false;
          this.renderAdminViewFromData(state.adminData);
          const el = document.getElementById('admNewBarcode');
          if (el) el.focus();
        }
      });
      return;
    }

    proceedToEdit();
  },

  declineEditDuplicateProduct() {
    this._pendingDuplicateProduct = null;
    this.closeGenericModal();
    // Stay in Add Product mode, clear duplicate barcode only, preserve unrelated info, focus barcode input
    state.adminNewProduct.barcode = '';
    state.adminNewProduct.barcodeVerified = false;
    state.adminNewProduct.verifying = false;
    this.renderAdminViewFromData(state.adminData);
    setTimeout(() => {
      const el = document.getElementById('admNewBarcode');
      if (el) {
        el.value = '';
        el.focus();
      }
    }, 20);
  },

  selectAdminProductRow(productId) {
    const nextId = String(productId || '').trim();
    if (!nextId) return;
    if (String(state.adminSelectedProductId || '') === nextId) {
      state.adminSelectedProductId = null;
    } else {
      state.adminSelectedProductId = nextId;
    }
    this.renderAdminViewFromData(state.adminData);
  },

  hasAnyUnsavedAdminProductEdits() {
    const hasRowDrafts = Object.keys(state.adminRowDrafts || {}).length > 0;
    const hasFormEdits =
      state.adminProductFormMode === 'edit' && this.hasUnsavedAdminProductChanges();
    return hasRowDrafts || hasFormEdits;
  },

  guardUnsavedAdminChanges(actionLabel, onProceed) {
    if (!this.hasAnyUnsavedAdminProductEdits()) {
      onProceed();
      return;
    }
    this.showAdminConfirmDialog({
      title: 'Unsaved Product Changes',
      message: `You have unsaved product changes. Discard your unsaved changes and ${actionLabel}, or cancel to save them first?`,
      yesLabel: 'Discard Changes',
      noLabel: 'Cancel (Stay & Save)',
      onYes: () => {
        state.adminRowDrafts = {};
        state.adminRowErrors = {};
        if (state.adminProductFormMode === 'edit') {
          state.adminProductFormMode = null;
          state.adminAddProductOpen = false;
          state.adminEditingProductId = null;
          state.adminProductSnapshot = null;
          this.resetAdminNewProductState();
        }
        onProceed();
      },
      onNo: () => { }
    });
  },

  toggleAdminBarcodeSearch() {
    if (!state.adminBarcodeSearchOpen) {
      state.adminBarcodeSearchOpen = true;
      this.renderAdminViewFromData(state.adminData);
    }
    setTimeout(() => {
      const input = document.getElementById('adminBarcodeSearchInput');
      if (input) {
        input.focus();
        input.select();
      }
    }, 20);
  },

  closeAdminBarcodeDropdown() {
    state.adminBarcodeSearchDropdownOpen = false;
    state.adminBarcodeSearchActiveIdx = -1;
    const dd = document.getElementById('adminBarcodeSearchDropdown');
    if (dd) dd.style.display = 'none';
  },

  renderAdminBarcodeDropdownDom() {
    const dd = document.getElementById('adminBarcodeSearchDropdown');
    if (!dd) return;
    if (!state.adminBarcodeSearchDropdownOpen || !state.adminBarcodeSearchQuery) {
      dd.style.display = 'none';
      dd.innerHTML = '';
      return;
    }
    dd.style.display = 'block';

    if (state.adminBarcodeSearchLoading) {
      dd.innerHTML = `<div class="admin-barcode-dropdown-status">Searching...</div>`;
      return;
    }
    if (state.adminBarcodeSearchError) {
      dd.innerHTML = `<div class="admin-barcode-dropdown-status admin-barcode-dropdown-error">${escapeHtml(state.adminBarcodeSearchError)}</div>`;
      return;
    }
    const items = state.adminBarcodeSearchResults || [];
    if (items.length === 0) {
      dd.innerHTML = `<div class="admin-barcode-dropdown-status">No matching barcodes found.</div>`;
      return;
    }

    const listHtml = items
      .map((item, idx) => {
        const isActive = idx === state.adminBarcodeSearchActiveIdx;
        return `
          <button
            type="button"
            role="option"
            aria-selected="${isActive ? 'true' : 'false'}"
            id="admBcOpt_${idx}"
            class="admin-barcode-dropdown-item ${isActive ? 'active' : ''}"
            onmouseenter="app.setAdminBarcodeActiveIdx(${idx})"
            onmousedown="event.preventDefault(); app.selectAdminSearchedProduct('${escapeHtml(String(item.id))}')"
          >
            <code dir="ltr" class="admin-barcode-dropdown-code">${escapeHtml(item.barcode)}</code>
            <span class="admin-barcode-dropdown-name">${escapeHtml(item.product_name)}</span>
          </button>
        `;
      })
      .join('');

    const moreHint = state.adminBarcodeSearchHasMore
      ? `<div class="admin-barcode-dropdown-hint">More matching barcodes available — enter additional digits to narrow results.</div>`
      : '';

    dd.innerHTML = listHtml + moreHint;
  },

  setAdminBarcodeActiveIdx(idx) {
    state.adminBarcodeSearchActiveIdx = idx;
    const dd = document.getElementById('adminBarcodeSearchDropdown');
    if (!dd) return;
    dd.querySelectorAll('.admin-barcode-dropdown-item').forEach((el, i) => {
      const active = i === idx;
      el.classList.toggle('active', active);
      el.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  },

  onAdminBarcodeSearchKeyDown(e) {
    const key = e.key;

    // Allow keyboard navigation & control keys
    if (key === 'Escape') {
      e.preventDefault();
      this.closeAdminBarcodeDropdown();
      return;
    }
    if (key === 'ArrowDown') {
      e.preventDefault();
      const len = (state.adminBarcodeSearchResults || []).length;
      if (len > 0) {
        state.adminBarcodeSearchDropdownOpen = true;
        const nextIdx = (state.adminBarcodeSearchActiveIdx + 1) % len;
        state.adminBarcodeSearchActiveIdx = nextIdx;
        this.renderAdminBarcodeDropdownDom();
        document.getElementById(`admBcOpt_${nextIdx}`)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (key === 'ArrowUp') {
      e.preventDefault();
      const len = (state.adminBarcodeSearchResults || []).length;
      if (len > 0) {
        state.adminBarcodeSearchDropdownOpen = true;
        const nextIdx =
          state.adminBarcodeSearchActiveIdx <= 0 ? len - 1 : state.adminBarcodeSearchActiveIdx - 1;
        state.adminBarcodeSearchActiveIdx = nextIdx;
        this.renderAdminBarcodeDropdownDom();
        document.getElementById(`admBcOpt_${nextIdx}`)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (key === 'Enter') {
      e.preventDefault();
      const items = state.adminBarcodeSearchResults || [];
      if (state.adminBarcodeSearchActiveIdx >= 0 && items[state.adminBarcodeSearchActiveIdx]) {
        this.selectAdminSearchedProduct(items[state.adminBarcodeSearchActiveIdx].id);
        return;
      }
      const q = String(state.adminBarcodeSearchQuery || '').trim();
      if (!q) return;
      const exact = items.find((it) => it.barcode === q);
      if (exact) {
        this.selectAdminSearchedProduct(exact.id);
        return;
      }
      if (items.length === 1) {
        this.selectAdminSearchedProduct(items[0].id);
        return;
      }
      // Run immediate search (bypass debounce) and auto-select if an exact match exists
      this.executeAdminBarcodePrefixSearch(q, { autoSelectExact: true });
      return;
    }

    // Allow navigation, editing, and clipboard shortcuts (Ctrl/Cmd+A/C/V/X/Z)
    if (
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)
    ) {
      return;
    }

    // Block all non-numerical characters strictly
    if (key.length === 1 && !/^\d$/.test(key)) {
      e.preventDefault();
    }
  },

  onAdminBarcodeSearchInput(inputEl) {
    const rawVal = String(inputEl ? inputEl.value : '');
    const digitsOnly = rawVal.replace(/\D/g, '');
    if (inputEl && inputEl.value !== digitsOnly) {
      inputEl.value = digitsOnly;
    }

    state.adminBarcodeSearchQuery = digitsOnly;
    state.adminBarcodeSearchError = '';
    state.adminBarcodeSearchActiveIdx = -1;

    if (state.adminBarcodeSearchTimer) {
      clearTimeout(state.adminBarcodeSearchTimer);
      state.adminBarcodeSearchTimer = null;
    }

    if (!digitsOnly) {
      state.adminBarcodeSearchSeq += 1;
      state.adminBarcodeSearchLoading = false;
      state.adminBarcodeSearchResults = [];
      state.adminBarcodeSearchHasMore = false;
      this.closeAdminBarcodeDropdown();
      return;
    }

    state.adminBarcodeSearchDropdownOpen = true;
    state.adminBarcodeSearchLoading = true;
    this.renderAdminBarcodeDropdownDom();

    // Debounce 260ms to prevent excessive Supabase requests while typing
    state.adminBarcodeSearchTimer = setTimeout(() => {
      this.executeAdminBarcodePrefixSearch(digitsOnly);
    }, 260);
  },

  async executeAdminBarcodePrefixSearch(prefix, { autoSelectExact = false } = {}) {
    const cleanPrefix = String(prefix || '').replace(/\D/g, '');
    if (!cleanPrefix) return;

    const seq = ++state.adminBarcodeSearchSeq;
    state.adminBarcodeSearchLoading = true;
    state.adminBarcodeSearchError = '';
    state.adminBarcodeSearchDropdownOpen = true;
    this.renderAdminBarcodeDropdownDom();

    try {
      const res = await apiFetch(
        `/api/admin/products/search-barcode?prefix=${encodeURIComponent(cleanPrefix)}&limit=20`
      );
      // Guard against out-of-order stale responses
      if (seq !== state.adminBarcodeSearchSeq) return;

      state.adminBarcodeSearchLoading = false;
      state.adminBarcodeSearchResults = Array.isArray(res?.results) ? res.results : [];
      state.adminBarcodeSearchHasMore = Boolean(res?.has_more);
      state.adminBarcodeSearchActiveIdx = state.adminBarcodeSearchResults.length > 0 ? 0 : -1;

      if (autoSelectExact) {
        const exact = state.adminBarcodeSearchResults.find((it) => it.barcode === cleanPrefix);
        if (exact) {
          this.selectAdminSearchedProduct(exact.id);
          return;
        }
        if (state.adminBarcodeSearchResults.length === 0) {
          showToast('No matching barcodes found.');
        }
      }

      this.renderAdminBarcodeDropdownDom();
    } catch (err) {
      if (seq !== state.adminBarcodeSearchSeq) return;
      console.error('[Admin Barcode Search Error]', err?.message);
      state.adminBarcodeSearchLoading = false;
      state.adminBarcodeSearchResults = [];
      state.adminBarcodeSearchHasMore = false;
      state.adminBarcodeSearchError = 'Unable to search the product database. Please try again.';
      this.renderAdminBarcodeDropdownDom();
    }
  },

  selectAdminSearchedProduct(productId) {
    const targetId = String(productId || '').trim();
    if (!targetId) return;

    this.guardUnsavedAdminChanges('switch to the selected product', async () => {
      this.closeAdminBarcodeDropdown();
      try {
        const res = await apiFetch(`/api/admin/products/${encodeURIComponent(targetId)}`);
        const product = res?.product;
        if (!product) {
          showToast('The selected product could not be found.');
          return;
        }

        const displayBarcode = String(product.barcode || product.barcode_ean || '').trim();
        state.adminBarcodeSearchQuery = displayBarcode;
        state.adminBarcodeFilter = {
          id: String(product.id),
          barcode: displayBarcode,
          product
        };
        state.adminSelectedProductId = String(product.id);
        state.adminResetCatalogueScroll = true;

        // Ensure fresh Supabase product is reflected in state.adminData.products
        if (state.adminData && Array.isArray(state.adminData.products)) {
          const idx = state.adminData.products.findIndex((p) => String(p.id) === String(product.id));
          if (idx !== -1) {
            state.adminData.products[idx] = product;
          } else {
            state.adminData.products.unshift(product);
          }
        }

        this.renderAdminViewFromData(state.adminData);

        // Scroll smoothly to the product table if outside viewport
        setTimeout(() => {
          const tableWrap = document.getElementById('adminCatalogueTableWrap');
          if (tableWrap && typeof tableWrap.scrollIntoView === 'function') {
            const rect = tableWrap.getBoundingClientRect();
            if (rect.top < 0 || rect.bottom > window.innerHeight) {
              tableWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }, 30);
      } catch (err) {
        const msg =
          err?.status === 404 || /could not be found|not found/i.test(err?.message || '')
            ? 'The selected product could not be found.'
            : 'Unable to search the product database. Please try again.';
        showToast(msg);
      }
    });
  },

  clearAdminBarcodeSearch() {
    this.guardUnsavedAdminChanges('clear the barcode search filter', () => {
      if (state.adminBarcodeSearchTimer) {
        clearTimeout(state.adminBarcodeSearchTimer);
        state.adminBarcodeSearchTimer = null;
      }
      state.adminBarcodeSearchSeq += 1;
      state.adminBarcodeSearchOpen = false;
      state.adminBarcodeSearchQuery = '';
      state.adminBarcodeSearchResults = [];
      state.adminBarcodeSearchLoading = false;
      state.adminBarcodeSearchError = '';
      state.adminBarcodeSearchHasMore = false;
      state.adminBarcodeSearchDropdownOpen = false;
      state.adminBarcodeSearchActiveIdx = -1;
      state.adminBarcodeFilter = null;
      state.adminResetCatalogueScroll = true;
      this.renderAdminViewFromData(state.adminData);
    });
  },

  openAddNewProductSection() {
    state.adminEditReturnScrollY = window.scrollY || 0;
    this.resetAdminNewProductState();
    state.adminProductFormMode = 'add';
    state.adminAddProductOpen = true;
    state.adminEditingProductId = null;
    state.adminProductSnapshot = null;
    this.renderAdminViewFromData(state.adminData);
    this.showAdminPopup('Enter the barcode', () => {
      const el = document.getElementById('admNewBarcode');
      if (el) el.focus();
    });
  },

  async openEditProductSection(explicitProductId = null) {
    const targetId = String(explicitProductId || state.adminSelectedProductId || '').trim();
    if (!targetId) {
      showToast('Please select a product to edit.');
      return;
    }

    state.adminEditReturnScrollY = window.scrollY || 0;
    state.adminSelectedProductId = targetId;
    this.resetAdminNewProductState();
    state.adminProductFormMode = 'edit';
    state.adminAddProductOpen = true;
    state.adminEditingProductId = targetId;
    state.adminNewProduct.loading = true;
    this.renderAdminViewFromData(state.adminData);

    try {
      const res = await apiFetch(`/api/admin/products/${encodeURIComponent(targetId)}`);
      const p = res?.product;
      if (!p) {
        throw new Error('Could not load product details from Supabase.');
      }

      const np = state.adminNewProduct;
      np.loading = false;
      np.barcode = String(p.barcode || p.barcode_ean || '').trim();
      np.barcodeVerified = true;
      np.product_name = String(p.product_name || p.title || '').trim();
      np.category = String(p.category || p.raw_category || '').trim();
      np.country_of_origin = String(p.country_of_origin || p.raw_country || '').trim();
      np.barcode_country = np.country_of_origin;
      if (FOUR_REGION_COUNTRIES.includes(np.country_of_origin)) {
        np.countrySelectMode = np.country_of_origin;
      } else if (np.country_of_origin) {
        np.countrySelectMode = np.country_of_origin;
      } else {
        np.countrySelectMode = '';
      }
      np.worldCountryQuery = '';
      np.supplier = String(p.brand || p.supplier || '').trim();
      np.price = this.formatDecimal2(p.regular_price_ils !== undefined ? p.regular_price_ils : p.price_ils, '0.00');
      np.cost = this.formatDecimal2(p.cost_ils, '0.00');
      np.items_in_stock = this.formatInteger(p.stock_quantity, '0');
      np.volume_weight = String(p.volume_weight || '').trim();
      np.image_link = String(p.image_link || p.raw_image_link || '').trim();
      np.existing_image_url = p.has_placeholder_image ? '' : String(p.primary_image_url || '').trim();
      np.image_data_url = '';
      np.image_file_name = '';
      np.remove_image = false;
      np.ingredients = String(p.ingredients || '').trim();
      np.error_message = '';

      state.adminProductSnapshot = this.captureAdminProductSnapshot();
      this.renderAdminViewFromData(state.adminData);

      const formEl = document.getElementById('adminAddProductForm');
      if (formEl && typeof formEl.scrollIntoView === 'function') {
        formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (err) {
      state.adminProductFormMode = null;
      state.adminAddProductOpen = false;
      state.adminEditingProductId = null;
      state.adminProductSnapshot = null;
      this.resetAdminNewProductState();
      this.renderAdminViewFromData(state.adminData);
      showToast(err.message || 'Failed to load product details for editing.');
    }
  },

  closeAdminProductFormAndRestore() {
    const returnScroll = state.adminEditReturnScrollY || 0;
    state.adminAddProductOpen = false;
    state.adminProductFormMode = null;
    state.adminEditingProductId = null;
    state.adminProductSnapshot = null;
    this.resetAdminNewProductState();
    this.renderAdminViewFromData(state.adminData);
    setTimeout(() => {
      if (returnScroll > 0) window.scrollTo({ top: returnScroll, behavior: 'auto' });
    }, 10);
  },

  cancelAddNewProduct() {
    if (state.adminProductFormMode === 'edit' && this.hasUnsavedAdminProductChanges()) {
      this.showAdminConfirmDialog({
        title: 'Unsaved Changes',
        message: 'You have unsaved changes. Are you sure you want to cancel?',
        yesLabel: 'Yes',
        noLabel: 'No',
        onYes: () => this.closeAdminProductFormAndRestore(),
        onNo: () => { }
      });
      return;
    }
    this.closeAdminProductFormAndRestore();
  },

  onAdminBarcodeInput(val) {
    const np = state.adminNewProduct;
    np.barcode = val;
    np.error_message = '';
    if (state.adminProductFormMode !== 'edit' && np.barcodeVerified) {
      np.barcodeVerified = false;
      this.renderAdminViewFromData(state.adminData);
      const el = document.getElementById('admNewBarcode');
      if (el) {
        el.focus();
        el.setSelectionRange(val.length, val.length);
      }
    }
  },

  removeAdminProductImage(e) {
    if (e) e.stopPropagation();
    const np = state.adminNewProduct;
    np.image_data_url = '';
    np.image_file_name = '';
    np.image_link = '';
    np.remove_image = true;
    this.renderAdminViewFromData(state.adminData);
  },

  restoreAdminProductImage(e) {
    if (e) e.stopPropagation();
    const np = state.adminNewProduct;
    np.image_data_url = '';
    np.image_file_name = '';
    np.remove_image = false;
    if (state.adminProductSnapshot && state.adminProductSnapshot.image_link) {
      np.image_link = state.adminProductSnapshot.image_link;
    }
    this.renderAdminViewFromData(state.adminData);
  },

  async verifyAdminBarcode() {
    const inputEl = document.getElementById('admNewBarcode');
    const rawBarcode = (inputEl ? inputEl.value : state.adminNewProduct.barcode || '').trim();
    const np = state.adminNewProduct;
    np.barcode = rawBarcode;
    np.error_message = '';

    if (!rawBarcode) {
      np.barcodeVerified = false;
      this.renderAdminViewFromData(state.adminData);
      this.showAdminPopup('Re-enter the barcode', () => {
        const el = document.getElementById('admNewBarcode');
        if (el) {
          el.focus();
          el.select();
        }
      });
      return;
    }

    np.verifying = true;
    this.renderAdminViewFromData(state.adminData);

    try {
      const res = await apiFetch(`/api/admin/barcode-lookup?barcode=${encodeURIComponent(rawBarcode)}`);

      // Server-side duplicate barcode check (executed BEFORE any external lookup/AI/web search)
      if (res && res.duplicate && res.existing_product) {
        np.verifying = false;
        np.barcodeVerified = false;
        this.renderAdminViewFromData(state.adminData);
        this.showDuplicateProductModal(res.existing_product);
        return;
      }

      if (!res || !res.found) {
        throw new Error('Re-enter the barcode');
      }
      const p = res.product || res;
      np.verifying = false;
      np.barcode = res.barcode || rawBarcode;
      np.barcodeVerified = true;
      np.product_name = res.product_name || p.product_name || '';
      np.category = res.category || p.category || '';
      np.country_of_origin = res.country || p.country_of_origin || '';
      np.barcode_country = np.country_of_origin;
      if (FOUR_REGION_COUNTRIES.includes(np.country_of_origin)) {
        np.countrySelectMode = np.country_of_origin;
      } else if (np.country_of_origin) {
        np.countrySelectMode = np.country_of_origin;
      } else {
        np.countrySelectMode = '';
      }
      np.worldCountryQuery = '';
      np.supplier = res.brand || res.producer || p.brand || p.supplier || '';
      np.ingredients = res.ingredients || p.ingredients || '';
      np.image_link = res.image_url || p.image_url || '';
      np.sources = Array.isArray(res.sources) ? res.sources : [];
      np.unverified_fields = Array.isArray(res.unverified_fields) ? res.unverified_fields : [];
      np.ai_notice =
        res.ai_diagnostics && !res.ai_diagnostics.ok
          ? `OpenAI API (${res.ai_diagnostics.errorCode || res.ai_diagnostics.status}): ${res.ai_diagnostics.errorMessage || 'Unavailable — populated from live public web sources.'}`
          : '';
      this.renderAdminViewFromData(state.adminData);
      showToast(`Barcode ${np.barcode} verified!`);
    } catch {
      np.verifying = false;
      np.barcodeVerified = false;
      this.renderAdminViewFromData(state.adminData);
      this.showAdminPopup('Re-enter the barcode', () => {
        const el = document.getElementById('admNewBarcode');
        if (el) {
          el.focus();
          el.select();
        }
      });
    }
  },

  onAdminCountrySelectChange(val) {
    const np = state.adminNewProduct;
    np.countrySelectMode = val;
    if (val === 'Other') {
      np.worldCountryQuery = '';
    } else {
      np.country_of_origin = val;
    }
    this.renderAdminViewFromData(state.adminData);
    if (val === 'Other') {
      setTimeout(() => document.getElementById('admWorldCountryFilter')?.focus(), 20);
    }
  },

  onAdminWorldCountryFilter(query) {
    state.adminNewProduct.worldCountryQuery = query;
    const listEl = document.getElementById('admWorldCountryList');
    if (!listEl) return;
    const q = String(query || '').trim().toLowerCase();
    const matches = q
      ? WORLD_COUNTRIES.filter((c) => c.toLowerCase().includes(q))
      : WORLD_COUNTRIES;
    if (matches.length === 0) {
      listEl.innerHTML = `<div style="padding:8px 10px;font-size:0.84rem;color:var(--dm-muted);">No matching countries</div>`;
      return;
    }
    listEl.innerHTML = matches
      .map(
        (c) => `
        <button
          type="button"
          class="admin-world-country-option ${state.adminNewProduct.country_of_origin === c ? 'selected' : ''}"
          onclick="app.selectAdminWorldCountry('${escapeHtml(c).replace(/'/g, "\\'")}')"
        >${escapeHtml(c)}</button>
      `
      )
      .join('');
  },

  selectAdminWorldCountry(countryName) {
    state.adminNewProduct.country_of_origin = countryName;
    state.adminNewProduct.countrySelectMode = FOUR_REGION_COUNTRIES.includes(countryName) ? countryName : 'Other';
    state.adminNewProduct.worldCountryQuery = countryName;
    this.renderAdminViewFromData(state.adminData);
  },

  handleAdminImageDragOver(e) {
    e.preventDefault();
    if (!state.adminNewProduct.barcodeVerified) return;
    e.currentTarget.classList.add('drag-over');
  },

  handleAdminImageDragLeave(e) {
    e.currentTarget.classList.remove('drag-over');
  },

  handleAdminImageDrop(e) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    if (!state.adminNewProduct.barcodeVerified) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) this.processAdminImageFile(file);
  },

  handleAdminImageInputChange(e) {
    const file = e.target?.files?.[0];
    if (file) this.processAdminImageFile(file);
  },

  processAdminImageFile(file) {
    if (!file.type || !file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = String(ev.target?.result || '');
      // If mobile photo > 1.8MB, downscale gently to max 1400px while preserving transparency for PNG/WebP
      if (file.size > 1.8 * 1024 * 1024) {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1400;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const outMime = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
          state.adminNewProduct.image_data_url = canvas.toDataURL(outMime, 0.88);
          state.adminNewProduct.image_file_name = file.name;
          state.adminNewProduct.remove_image = false;
          this.renderAdminViewFromData(state.adminData);
        };
        img.src = dataUrl;
      } else {
        state.adminNewProduct.image_data_url = dataUrl;
        state.adminNewProduct.image_file_name = file.name;
        state.adminNewProduct.remove_image = false;
        this.renderAdminViewFromData(state.adminData);
      }
    };
    reader.readAsDataURL(file);
  },

  openRemoveProductModal() {
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) return;
    const isHe = state.lang === 'he';
    const selectedId = String(state.adminSelectedProductId || '').trim();
    if (!selectedId) {
      showToast(isHe ? 'בחרו מוצר מהרשימה לפני ההסרה.' : 'Please select a product to remove.');
      return;
    }

    const selectedProd = (state.adminData?.products || []).find((p) => String(p.id) === selectedId);
    if (!selectedProd) {
      showToast(isHe ? 'המוצר הנבחר לא נמצא.' : 'The selected product could not be found.');
      return;
    }

    const prodName = String(selectedProd.product_name || selectedProd.title || '');
    const prodBarcode = String(selectedProd.barcode || selectedProd.barcode_ean || selectedProd.id);

    content.innerHTML = `
      <button type="button" class="modal-close-btn" onclick="app.closeGenericModal()" aria-label="Close">×</button>
      <div style="padding-right:36px;" dir="${isHe ? 'rtl' : 'ltr'}">
        <h3 style="margin:0 0 10px;color:var(--brand-red);">${isHe ? 'אישור מחיקת מוצר' : 'Confirm Product Deletion'}</h3>
        <p style="margin:0 0 12px;color:var(--dm-ink);line-height:1.5;">
          ${isHe
        ? `האם אתם בטוחים שברצונכם למחוק לצמיתות את המוצר <strong>${escapeHtml(prodName)}</strong> (<code dir="ltr">${escapeHtml(prodBarcode)}</code>) ממסד הנתונים? פעולה זו אינה ניתנת לביטול.`
        : `Are you sure you want to permanently delete <strong>${escapeHtml(prodName)}</strong> (<code dir="ltr">${escapeHtml(prodBarcode)}</code>) from Supabase? This action cannot be undone.`
      }
        </p>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px;">
          <button type="button" id="adminDeleteCancelBtn" class="btn-outline" onclick="app.closeGenericModal()">${isHe ? 'ביטול' : 'Cancel'}</button>
          <button type="button" id="adminDeleteConfirmBtn" class="btn-red" onclick="app.confirmRemoveProduct('${escapeHtml(selectedId)}')">${isHe ? 'כן, מחק מוצר' : 'Yes, Delete Product'}</button>
        </div>
      </div>
    `;
    bd.style.display = 'flex';
    setTimeout(() => document.getElementById('adminDeleteCancelBtn')?.focus(), 30);
  },

  async confirmRemoveProduct(explicitId = null) {
    const prodId = String(explicitId || state.adminSelectedProductId || '').trim();
    if (!prodId) return;
    const confirmBtn = document.getElementById('adminDeleteConfirmBtn');
    if (confirmBtn) {
      if (confirmBtn.disabled) return;
      confirmBtn.disabled = true;
      confirmBtn.textContent = state.lang === 'he' ? 'מוחק...' : 'Deleting...';
    }
    try {
      const res = await apiFetch(`/api/admin/products/${encodeURIComponent(prodId)}`, {
        method: 'DELETE'
      });
      this.closeGenericModal();
      if (String(state.adminSelectedProductId || '') === prodId) {
        state.adminSelectedProductId = null;
      }
      if (state.adminBarcodeFilter && String(state.adminBarcodeFilter.id) === prodId) {
        state.adminBarcodeFilter = null;
        state.adminBarcodeSearchQuery = '';
      }
      showToast(res.message || 'Product removed from Supabase.');
      const allData = await apiFetch('/api/products?limit=0&refresh=1');
      state.allProducts = allData.products || [];
      this.renderHomepageSections();
      await this.loadAndRenderAdminView({ preserveAddForm: false });
      this.loadProducts({ refresh: true });
    } catch (err) {
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = state.lang === 'he' ? 'כן, מחק מוצר' : 'Yes, Delete Product';
      }
      showToast(err.message);
    }
  },

  syncAdminTableTenRowScroll(wrapId, tableSelector, stateScrollKey, fallbackRowHeight = 54) {
    const wrap = document.getElementById(wrapId);
    if (!wrap) return;
    const table = wrap.querySelector(tableSelector);
    if (!table) return;
    const thead = table.querySelector('thead');
    const allRows = Array.from(table.querySelectorAll('tbody tr'));
    const dataRows = allRows.filter((tr) => !tr.querySelector('td[colspan]'));
    const maxVisibleRows = 10;

    if (dataRows.length <= maxVisibleRows) {
      wrap.classList.add('no-vscroll');
      wrap.style.setProperty('height', 'auto', 'important');
      wrap.style.setProperty('max-height', 'none', 'important');
      wrap.style.setProperty('overflow-y', 'visible', 'important');
      wrap.scrollTop = 0;
      if (stateScrollKey) state[stateScrollKey] = 0;
      return;
    }

    wrap.classList.remove('no-vscroll');
    wrap.style.setProperty('overflow-y', 'auto', 'important');
    wrap.style.setProperty('overflow-x', 'auto', 'important');

    const rawHeaderH = thead ? thead.getBoundingClientRect().height : 0;
    const headerHeight = rawHeaderH > 0 ? rawHeaderH : 44;

    // Measure every data row and compute the minimum 10-consecutive-row window sum
    // so that even when row heights vary, no more than 10 data rows are visible simultaneously.
    const rowHeights = dataRows.map((tr) => {
      const h = tr.getBoundingClientRect().height;
      return h > 0 ? h : fallbackRowHeight;
    });

    let windowSum = 0;
    for (let i = 0; i < maxVisibleRows; i++) {
      windowSum += rowHeights[i];
    }
    let minTenRowsHeight = windowSum;
    for (let i = maxVisibleRows; i < rowHeights.length; i++) {
      windowSum += rowHeights[i] - rowHeights[i - maxVisibleRows];
      if (windowSum < minTenRowsHeight) {
        minTenRowsHeight = windowSum;
      }
    }

    const targetHeight = Math.floor(headerHeight + minTenRowsHeight);
    const isSmallViewport = window.innerWidth <= 1024;
    const viewportCap = isSmallViewport
      ? Math.max(320, Math.floor(window.innerHeight * 0.58))
      : targetHeight;
    const finalHeight = Math.min(targetHeight, viewportCap);

    wrap.style.setProperty('height', `${finalHeight}px`, 'important');
    wrap.style.setProperty('max-height', `${finalHeight}px`, 'important');

    // Re-sync automatically if fonts/layout settle and change rendered row heights
    if (typeof ResizeObserver !== 'undefined' && !wrap._tenRowObserver) {
      wrap._tenRowObserver = new ResizeObserver(() => {
        if (!document.body.contains(wrap)) {
          wrap._tenRowObserver.disconnect();
          return;
        }
        if (wrap._syncingTenRow) return;
        wrap._syncingTenRow = true;
        requestAnimationFrame(() => {
          wrap._syncingTenRow = false;
          this.syncAdminTableTenRowScroll(wrapId, tableSelector, stateScrollKey, fallbackRowHeight);
        });
      });
      wrap._tenRowObserver.observe(table);
    }
  },

  scrollToAdminSection(sectionId) {
    const target = document.getElementById(sectionId);
    if (!target) return;
    state.adminActiveNavSection = sectionId;
    document.querySelectorAll('#adminSideNav .admin-side-nav-link').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-section') === sectionId);
    });
    const headerH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h'), 10) || 88;
    const top = target.getBoundingClientRect().top + window.scrollY - headerH - 16;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  },

  syncAdminCatalogueScrollContainer() {
    this.syncAdminTableTenRowScroll(
      'adminCatalogueTableWrap',
      'table.admin-catalogue-table',
      'adminCatalogueScrollTop',
      54
    );
  },

  syncAdminBackInStockScrollContainer() {
    this.syncAdminTableTenRowScroll(
      'adminBackInStockTableWrap',
      'table.admin-back-in-stock-table',
      'adminBisScrollTop',
      54
    );
  },

  toggleAdminBisSearch() {
    state.adminBisSearchOpen = !state.adminBisSearchOpen;
    if (!state.adminBisSearchOpen) {
      state.adminBisSearchQuery = '';
      state.adminBisSearchResults = [];
      state.adminBisSearchError = '';
      state.adminBisSearchLoading = false;
    }
    this.renderAdminViewFromData(state.adminData);
    if (state.adminBisSearchOpen) {
      this.executeAdminBisSearch('');
      setTimeout(() => {
        const input = document.getElementById('adminBisSearchInput');
        if (input) input.focus();
      }, 20);
    }
  },

  onAdminBisSearchInput(inputEl) {
    const val = String(inputEl?.value ?? '');
    state.adminBisSearchQuery = val;
    if (state.adminBisSearchTimer) {
      clearTimeout(state.adminBisSearchTimer);
      state.adminBisSearchTimer = null;
    }
    state.adminBisSearchLoading = true;
    state.adminBisSearchError = '';
    this.renderAdminBisSearchResultsDom();
    state.adminBisSearchTimer = setTimeout(() => {
      this.executeAdminBisSearch(val.trim());
    }, 150);
  },

  async executeAdminBisSearch(query) {
    const seq = ++state.adminBisSearchSeq;
    state.adminBisSearchLoading = true;
    state.adminBisSearchError = '';
    this.renderAdminBisSearchResultsDom();
    try {
      const params = new URLSearchParams({ q: String(query || ''), limit: '40' });
      const res = await apiFetch(`/api/admin/back-in-stock/search?${params.toString()}`);
      if (seq !== state.adminBisSearchSeq) return;
      state.adminBisSearchResults = Array.isArray(res?.results) ? res.results : [];
      state.adminBisSearchLoading = false;
      state.adminBisSearchError = '';
      this.renderAdminBisSearchResultsDom();
    } catch (err) {
      if (seq !== state.adminBisSearchSeq) return;
      state.adminBisSearchLoading = false;
      state.adminBisSearchResults = [];
      state.adminBisSearchError = err.message || 'Unable to search products.';
      this.renderAdminBisSearchResultsDom();
    }
  },

  renderAdminBisSearchResultsDom() {
    const box = document.getElementById('adminBisSearchResultsBox');
    if (!box) return;
    if (state.adminBisSearchLoading) {
      box.innerHTML = `<div class="admin-barcode-dropdown-status">${escapeHtml(tbis('searching'))}</div>`;
      return;
    }
    if (state.adminBisSearchError) {
      box.innerHTML = `<div class="admin-barcode-dropdown-status admin-barcode-dropdown-error">${escapeHtml(state.adminBisSearchError)}</div>`;
      return;
    }
    const results = state.adminBisSearchResults || [];
    if (results.length === 0) {
      box.innerHTML = `<div class="admin-barcode-dropdown-status">${escapeHtml(tbis('noSearchMatches'))}</div>`;
      return;
    }
    const pendingSet = new Set((state.adminBisPending || []).map((p) => String(p.product_id)));
    box.innerHTML = results
      .map((item) => {
        const pid = String(item.product_id);
        const isPending = pendingSet.has(pid);
        const disabled = item.already_assigned || item.out_of_stock;
        return `
          <div class="admin-barcode-dropdown-item" style="cursor:${disabled ? 'not-allowed' : 'pointer'};opacity:${disabled ? '0.68' : '1'};" onclick="app.toggleAdminBisPending('${escapeHtml(pid)}')">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
              <input
                type="checkbox"
                ${isPending ? 'checked' : ''}
                ${disabled ? 'disabled' : ''}
                onclick="event.stopPropagation(); app.toggleAdminBisPending('${escapeHtml(pid)}')"
              />
              <code dir="ltr" class="admin-barcode-dropdown-code">${escapeHtml(item.barcode || pid)}</code>
              <span class="admin-orders-dropdown-meta">
                <strong>${escapeHtml(item.product_name)}</strong>
                <span class="admin-orders-dropdown-sub">${escapeHtml(item.country_of_origin)} · ₪${Number(item.price_ils || 0).toFixed(2)} · Stock: ${Number(item.stock_quantity || 0)}</span>
              </span>
            </div>
            <div style="flex-shrink:0;">
              ${
                item.already_assigned
                  ? `<span class="admin-bis-badge-assigned">${escapeHtml(tbis('badgeAlreadyAssigned'))}</span>`
                  : item.out_of_stock
                  ? `<span class="admin-bis-badge-oos">${escapeHtml(tbis('badgeOutOfStock'))}</span>`
                  : `<span class="badge-authentic">${escapeHtml(isPending ? tbis('btnSelected') : tbis('btnSelect'))}</span>`
              }
            </div>
          </div>
        `;
      })
      .join('');
  },

  toggleAdminBisPending(productId) {
    const pid = String(productId || '').trim();
    if (!pid) return;
    const assignedIds = new Set((state.adminData?.back_in_stock?.items || []).map((x) => String(x.product_id)));
    if (assignedIds.has(pid)) {
      showToast(tbis('msgDuplicateBlock'));
      return;
    }
    const existingIdx = (state.adminBisPending || []).findIndex((p) => String(p.product_id) === pid);
    if (existingIdx >= 0) {
      state.adminBisPending.splice(existingIdx, 1);
      this.renderAdminViewFromData(state.adminData);
      return;
    }
    const found =
      (state.adminBisSearchResults || []).find((r) => String(r.product_id) === pid) ||
      (state.adminData?.products || []).find((p) => String(p.id) === pid);
    if (!found) return;
    const stockQty = Number(found.stock_quantity ?? 0);
    if (stockQty <= 0) {
      showToast(tbis('msgOutOfStockBlock'));
      return;
    }
    state.adminBisPending.push({
      product_id: pid,
      barcode: String(found.barcode || found.barcode_ean || ''),
      product_name: String(found.product_name || found.title || ''),
      country_of_origin: String(found.country_of_origin || found.raw_country || '—'),
      brand: String(found.brand || found.supplier || ''),
      category: String(found.category || found.raw_category || ''),
      price_ils: Number(found.regular_price_ils ?? found.price_ils ?? 0),
      special_price_ils:
        found.special_price_ils !== null && found.special_price_ils !== undefined && Number(found.special_price_ils) > 0
          ? Number(found.special_price_ils)
          : null,
      cost_ils: Number(found.cost_ils ?? found.cost ?? 0),
      stock_quantity: stockQty,
      _pending: true
    });
    state.adminResetBisScroll = true;
    this.renderAdminViewFromData(state.adminData);
  },

  clearAdminBisPending() {
    state.adminBisPending = [];
    this.renderAdminViewFromData(state.adminData);
  },

  toggleAdminBisSelectAssigned(productId) {
    const pid = String(productId || '').trim();
    if (!pid) return;
    const idx = state.adminBisSelectedIds.indexOf(pid);
    if (idx >= 0) {
      state.adminBisSelectedIds.splice(idx, 1);
    } else {
      state.adminBisSelectedIds.push(pid);
    }
    this.renderAdminViewFromData(state.adminData);
  },

  async adminBisAddPendingProducts() {
    if (state.adminBisSaving) return;
    const pending = state.adminBisPending || [];
    if (pending.length === 0) {
      showToast(tbis('msgNoPending'));
      return;
    }
    state.adminBisSaving = true;
    this.renderAdminViewFromData(state.adminData);
    try {
      const product_ids = pending.map((p) => p.product_id);
      const res = await apiFetch('/api/admin/back-in-stock', {
        method: 'POST',
        body: JSON.stringify({ product_ids })
      });
      state.adminBisPending = [];
      state.adminBisSelectedIds = [];
      if (state.adminData) {
        state.adminData.back_in_stock = {
          items: res.items || [],
          total_count: res.total_count ?? (res.items || []).length,
          source: res.source || 'supabase',
          migration_required: Boolean(res.migration_required)
        };
      }
      await this.loadBackInStockPublic();
      this.renderHomepageSections();
      showToast(tbis('msgAddedSuccess'));
      if (Array.isArray(res.skipped) && res.skipped.length > 0) {
        showToast(res.skipped.map((s) => s.message).join(' '));
      }
      if (state.adminBisSearchOpen) {
        await this.executeAdminBisSearch(state.adminBisSearchQuery.trim());
      }
    } catch (err) {
      showToast(err.message || 'Unable to add products.');
    } finally {
      state.adminBisSaving = false;
      this.renderAdminViewFromData(state.adminData);
    }
  },

  adminBisOpenRemoveModal() {
    const selectedIds = state.adminBisSelectedIds || [];
    if (selectedIds.length === 0) {
      showToast(tbis('msgNoSelectedRemove'));
      return;
    }
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) return;
    content.innerHTML = `
      <h3 style="margin-top:0;color:var(--brand-red);">${escapeHtml(tbis('confirmRemoveTitle'))}</h3>
      <p style="font-size:0.94rem;line-height:1.55;margin-bottom:18px;">${escapeHtml(tbis('confirmRemoveBody'))}</p>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn-outline" onclick="app.closeGenericModal()">${escapeHtml(tbis('cancelBtn'))}</button>
        <button type="button" id="adminBisConfirmRemoveBtn" class="btn-red" onclick="app.adminBisConfirmRemove()">${escapeHtml(tbis('confirmBtn'))}</button>
      </div>
    `;
    bd.style.display = 'flex';
  },

  async adminBisConfirmRemove() {
    const selectedIds = [...(state.adminBisSelectedIds || [])];
    this.closeGenericModal();
    if (selectedIds.length === 0) return;
    state.adminBisSaving = true;
    this.renderAdminViewFromData(state.adminData);
    try {
      const res = await apiFetch('/api/admin/back-in-stock', {
        method: 'DELETE',
        body: JSON.stringify({ product_ids: selectedIds })
      });
      state.adminBisSelectedIds = [];
      if (state.adminData) {
        state.adminData.back_in_stock = {
          items: res.items || [],
          total_count: res.total_count ?? (res.items || []).length,
          source: res.source || 'supabase',
          migration_required: Boolean(res.migration_required)
        };
      }
      await this.loadBackInStockPublic();
      this.renderHomepageSections();
      showToast(res.message || 'Selected products removed from Back in stock this week.');
      if (state.adminBisSearchOpen) {
        await this.executeAdminBisSearch(state.adminBisSearchQuery.trim());
      }
    } catch (err) {
      showToast(err.message || 'Unable to remove selected products.');
    } finally {
      state.adminBisSaving = false;
      this.renderAdminViewFromData(state.adminData);
    }
  },

  syncAdminOrdersScrollContainer() {
    this.syncAdminTableTenRowScroll(
      'adminOrdersTableWrap',
      'table.admin-orders-table',
      'adminOrdersScrollTop',
      60
    );
  },

  toggleAdminOrderSearch() {
    if (state.adminOrderSearchOpen) {
      this.cancelAdminOrderSearch();
      return;
    }
    state.adminOrderSearchOpen = true;
    this.renderAdminViewFromData(state.adminData);
    setTimeout(() => {
      const input = document.getElementById('adminOrderSearchInput');
      if (input) {
        input.focus();
        input.select();
      }
    }, 20);
  },

  closeAdminOrderSearchDropdown() {
    state.adminOrderSearchDropdownOpen = false;
    state.adminOrderSearchActiveIdx = -1;
    const dd = document.getElementById('adminOrderSearchDropdown');
    if (dd) dd.style.display = 'none';
  },

  onAdminOrderSearchByChange(val) {
    state.adminOrderSearchBy = val === 'customer' ? 'customer' : 'order_number';
    state.adminOrderSearchQuery = '';
    state.adminOrderSearchSuggestions = [];
    state.adminOrderSearchError = '';
    state.adminOrderSearchDropdownOpen = false;
    state.adminOrderSearchActiveIdx = -1;
    state.adminOrderActiveFilter = null;
    state.adminFilteredOrders = null;
    state.adminResetOrdersScroll = true;
    this.renderAdminViewFromData(state.adminData);
    setTimeout(() => {
      const input = document.getElementById('adminOrderSearchInput');
      if (input) input.focus();
    }, 20);
  },

  setAdminOrderSearchActiveIdx(idx) {
    state.adminOrderSearchActiveIdx = idx;
    const dd = document.getElementById('adminOrderSearchDropdown');
    if (!dd) return;
    dd.querySelectorAll('.admin-barcode-dropdown-item').forEach((el, i) => {
      el.classList.toggle('active', i === idx);
      el.setAttribute('aria-selected', i === idx ? 'true' : 'false');
    });
  },

  renderAdminOrderSearchDropdown() {
    const dd = document.getElementById('adminOrderSearchDropdown');
    if (!dd) return;
    if (!state.adminOrderSearchDropdownOpen || !state.adminOrderSearchQuery.trim()) {
      dd.style.display = 'none';
      dd.innerHTML = '';
      return;
    }
    dd.style.display = 'block';

    if (state.adminOrderSearchLoading) {
      dd.innerHTML = `<div class="admin-barcode-dropdown-status">${escapeHtml(tao('searching'))}</div>`;
      return;
    }
    if (state.adminOrderSearchError) {
      dd.innerHTML = `<div class="admin-barcode-dropdown-status admin-barcode-dropdown-error">${escapeHtml(state.adminOrderSearchError)}</div>`;
      return;
    }
    const items = state.adminOrderSearchSuggestions || [];
    if (items.length === 0) {
      dd.innerHTML = `<div class="admin-barcode-dropdown-status">${escapeHtml(tao('noMatchingOrders'))}</div>`;
      return;
    }

    if (state.adminOrderSearchBy === 'customer') {
      dd.innerHTML = items
        .map((item, idx) => {
          const isActive = idx === state.adminOrderSearchActiveIdx;
          const badgeText = tao('ordersCountBadge', { count: item.order_count || 0 });
          const emailStyle = item.has_duplicate_name
            ? 'color:var(--dm-green);font-weight:700;'
            : '';
          return `
            <button
              type="button"
              role="option"
              aria-selected="${isActive ? 'true' : 'false'}"
              id="admOrdOpt_${idx}"
              class="admin-barcode-dropdown-item ${isActive ? 'active' : ''}"
              onmouseenter="app.setAdminOrderSearchActiveIdx(${idx})"
              onmousedown="event.preventDefault(); app.selectAdminOrderSuggestion(${idx})"
            >
              <span class="admin-orders-dropdown-meta">
                <strong>${escapeHtml(item.customer_name || '')}</strong>
                ${item.customer_email
              ? `<span class="admin-orders-dropdown-sub" dir="ltr" style="${emailStyle}">${escapeHtml(item.customer_email)}</span>`
              : ''
            }
              </span>
              <span class="badge-authentic" style="flex-shrink:0;">${escapeHtml(badgeText)}</span>
            </button>
          `;
        })
        .join('');
    } else {
      dd.innerHTML = items
        .map((item, idx) => {
          const isActive = idx === state.adminOrderSearchActiveIdx;
          return `
            <button
              type="button"
              role="option"
              aria-selected="${isActive ? 'true' : 'false'}"
              id="admOrdOpt_${idx}"
              class="admin-barcode-dropdown-item ${isActive ? 'active' : ''}"
              onmouseenter="app.setAdminOrderSearchActiveIdx(${idx})"
              onmousedown="event.preventDefault(); app.selectAdminOrderSuggestion(${idx})"
            >
              <code dir="ltr" class="admin-barcode-dropdown-code">${escapeHtml(item.order_number || '')}</code>
              <span class="admin-orders-dropdown-meta">
                <span class="admin-barcode-dropdown-name">${escapeHtml(item.customer_name || '')}</span>
                ${item.customer_email ? `<span class="admin-orders-dropdown-sub" dir="ltr">${escapeHtml(item.customer_email)}</span>` : ''}
              </span>
              <span dir="ltr" style="font-weight:700;font-size:0.84rem;flex-shrink:0;">₪${Number(item.total_amount || 0).toFixed(2)}</span>
            </button>
          `;
        })
        .join('');
    }
  },

  onAdminOrderSearchInput(inputEl) {
    const val = String(inputEl?.value ?? '');
    state.adminOrderSearchQuery = val;
    const trimmed = val.trim();

    if (state.adminOrderSearchTimer) {
      clearTimeout(state.adminOrderSearchTimer);
      state.adminOrderSearchTimer = null;
    }

    if (!trimmed) {
      state.adminOrderSearchSuggestions = [];
      state.adminOrderSearchLoading = false;
      state.adminOrderSearchError = '';
      state.adminOrderSearchDropdownOpen = false;
      state.adminOrderSearchActiveIdx = -1;
      if (state.adminOrderActiveFilter) {
        state.adminOrderActiveFilter = null;
        state.adminFilteredOrders = null;
        state.adminResetOrdersScroll = true;
        this.renderAdminViewFromData(state.adminData);
        setTimeout(() => {
          const el = document.getElementById('adminOrderSearchInput');
          if (el) el.focus();
        }, 10);
      } else {
        this.renderAdminOrderSearchDropdown();
      }
      return;
    }

    state.adminOrderSearchLoading = true;
    state.adminOrderSearchError = '';
    state.adminOrderSearchDropdownOpen = true;
    state.adminOrderSearchActiveIdx = -1;
    this.renderAdminOrderSearchDropdown();

    const seq = ++state.adminOrderSearchSeq;
    const searchBy = state.adminOrderSearchBy;
    state.adminOrderSearchTimer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          search_by: searchBy,
          q: trimmed,
          limit: '25'
        });
        const res = await apiFetch(`/api/admin/orders/search?${params.toString()}`);
        if (seq !== state.adminOrderSearchSeq) return;
        state.adminOrderSearchSuggestions = Array.isArray(res.suggestions) ? res.suggestions : [];
        state.adminOrderSearchLoading = false;
        state.adminOrderSearchError = '';
        state.adminOrderSearchActiveIdx = state.adminOrderSearchSuggestions.length > 0 ? 0 : -1;
        this.renderAdminOrderSearchDropdown();
      } catch (err) {
        if (seq !== state.adminOrderSearchSeq) return;
        state.adminOrderSearchLoading = false;
        state.adminOrderSearchSuggestions = [];
        state.adminOrderSearchError = err.message || tao('searchError');
        this.renderAdminOrderSearchDropdown();
      }
    }, 160);
  },

  onAdminOrderSearchKeyDown(event) {
    const items = state.adminOrderSearchSuggestions || [];
    if (event.key === 'ArrowDown') {
      if (!state.adminOrderSearchDropdownOpen || items.length === 0) return;
      event.preventDefault();
      const next = (state.adminOrderSearchActiveIdx + 1) % items.length;
      this.setAdminOrderSearchActiveIdx(next);
      return;
    }
    if (event.key === 'ArrowUp') {
      if (!state.adminOrderSearchDropdownOpen || items.length === 0) return;
      event.preventDefault();
      const prev = (state.adminOrderSearchActiveIdx - 1 + items.length) % items.length;
      this.setAdminOrderSearchActiveIdx(prev);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeAdminOrderSearchDropdown();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (state.adminOrderSearchDropdownOpen && state.adminOrderSearchActiveIdx >= 0 && items[state.adminOrderSearchActiveIdx]) {
        this.selectAdminOrderSuggestion(state.adminOrderSearchActiveIdx);
      } else {
        this.executeAdminOrderDirectSearch();
      }
    }
  },

  async selectAdminOrderSuggestion(idx) {
    const item = (state.adminOrderSearchSuggestions || [])[idx];
    if (!item) return;

    this.closeAdminOrderSearchDropdown();
    try {
      const params = new URLSearchParams({ search_by: state.adminOrderSearchBy });
      if (state.adminOrderSearchBy === 'customer') {
        if (item.customer_id) {
          params.set('customer_id', String(item.customer_id));
        } else if (item.customer_email) {
          params.set('customer_email', String(item.customer_email));
        } else {
          params.set('q', String(item.customer_name || ''));
        }
        state.adminOrderSearchQuery = item.customer_name || item.customer_email || '';
      } else {
        params.set('order_number', String(item.order_number || ''));
        state.adminOrderSearchQuery = item.order_number || '';
      }

      const res = await apiFetch(`/api/admin/orders/search?${params.toString()}`);
      state.adminFilteredOrders = Array.isArray(res.orders) ? res.orders : [];
      state.adminOrderActiveFilter =
        state.adminOrderSearchBy === 'customer'
          ? {
            type: 'customer',
            customer_id: item.customer_id || null,
            customer_email: item.customer_email || '',
            customer_name: item.customer_name || '',
            label: item.customer_email
              ? `${item.customer_name} (${item.customer_email})`
              : item.customer_name || ''
          }
          : {
            type: 'order_number',
            order_number: item.order_number || '',
            label: item.order_number || ''
          };
      state.adminResetOrdersScroll = true;
      this.renderAdminViewFromData(state.adminData);
    } catch (err) {
      showToast(err.message || tao('searchError'));
    }
  },

  async executeAdminOrderDirectSearch() {
    const trimmed = String(state.adminOrderSearchQuery || '').trim();
    if (!trimmed) {
      this.clearAdminOrderSearch();
      return;
    }
    this.closeAdminOrderSearchDropdown();
    try {
      const params = new URLSearchParams({
        search_by: state.adminOrderSearchBy,
        q: trimmed
      });
      const res = await apiFetch(`/api/admin/orders/search?${params.toString()}`);
      state.adminFilteredOrders = Array.isArray(res.orders) ? res.orders : [];
      state.adminOrderActiveFilter = {
        type: state.adminOrderSearchBy,
        query: trimmed,
        label: trimmed
      };
      state.adminResetOrdersScroll = true;
      this.renderAdminViewFromData(state.adminData);
    } catch (err) {
      showToast(err.message || tao('searchError'));
    }
  },

  clearAdminOrderSearch() {
    if (state.adminOrderSearchTimer) {
      clearTimeout(state.adminOrderSearchTimer);
      state.adminOrderSearchTimer = null;
    }
    state.adminOrderSearchQuery = '';
    state.adminOrderSearchSuggestions = [];
    state.adminOrderSearchLoading = false;
    state.adminOrderSearchError = '';
    state.adminOrderSearchDropdownOpen = false;
    state.adminOrderSearchActiveIdx = -1;
    state.adminOrderActiveFilter = null;
    state.adminFilteredOrders = null;
    state.adminResetOrdersScroll = true;
    this.renderAdminViewFromData(state.adminData);
    setTimeout(() => {
      const input = document.getElementById('adminOrderSearchInput');
      if (input) input.focus();
    }, 20);
  },

  cancelAdminOrderSearch() {
    if (state.adminOrderSearchTimer) {
      clearTimeout(state.adminOrderSearchTimer);
      state.adminOrderSearchTimer = null;
    }
    state.adminOrderSearchOpen = false;
    state.adminOrderSearchQuery = '';
    state.adminOrderSearchSuggestions = [];
    state.adminOrderSearchLoading = false;
    state.adminOrderSearchError = '';
    state.adminOrderSearchDropdownOpen = false;
    state.adminOrderSearchActiveIdx = -1;
    state.adminOrderActiveFilter = null;
    state.adminFilteredOrders = null;
    state.adminResetOrdersScroll = true;
    this.renderAdminViewFromData(state.adminData);
  },

  async refreshAdminOrders() {
    try {
      await this.loadAndRenderAdminView();
      if (state.adminOrderActiveFilter) {
        const f = state.adminOrderActiveFilter;
        const params = new URLSearchParams({ search_by: f.type === 'customer' ? 'customer' : 'order_number' });
        if (f.order_number) params.set('order_number', f.order_number);
        else if (f.customer_id) params.set('customer_id', f.customer_id);
        else if (f.customer_email) params.set('customer_email', f.customer_email);
        else if (f.query) params.set('q', f.query);
        const res = await apiFetch(`/api/admin/orders/search?${params.toString()}`);
        state.adminFilteredOrders = Array.isArray(res.orders) ? res.orders : [];
        this.renderAdminViewFromData(state.adminData);
      }
    } catch (err) {
      showToast(err.message || tao('searchError'));
    }
  },

  renderAdminViewFromData(data) {
    const container = document.getElementById('view-admin');
    if (!container || !data) return;

    const existingWrap = document.getElementById('adminCatalogueTableWrap');
    if (existingWrap && !state.adminResetCatalogueScroll) {
      state.adminCatalogueScrollTop = existingWrap.scrollTop || 0;
    }

    const isHe = state.lang === 'he';
    container.setAttribute('dir', isHe ? 'rtl' : 'ltr');
    container.setAttribute('lang', isHe ? 'he' : 'en');

    const k = data.kpis;
    const allAdminProducts = [...(data.products || [])]
      .filter((p) => p.status !== 'archived')
      .sort((a, b) => {
        const titleA = String(a.product_name || a.title || '');
        const titleB = String(b.product_name || b.title || '');
        return titleA.localeCompare(titleB, isHe ? 'he' : 'en', { sensitivity: 'base', numeric: true });
      });

    // When a barcode search filter is active, display ONLY the selected Supabase product
    let sortedAdminProducts = allAdminProducts;
    if (state.adminBarcodeFilter && state.adminBarcodeFilter.id) {
      const filteredMatch = allAdminProducts.find((p) => String(p.id) === String(state.adminBarcodeFilter.id));
      sortedAdminProducts = filteredMatch
        ? [filteredMatch]
        : state.adminBarcodeFilter.product
          ? [state.adminBarcodeFilter.product]
          : [];
    }

    const orderStatusOptions = [
      { val: 'pending', label: isHe ? 'ממתין' : 'Pending' },
      { val: 'paid', label: isHe ? 'שולם' : 'Paid' },
      { val: 'preparing', label: isHe ? 'בהכנה' : 'Preparing' },
      { val: 'out_for_delivery', label: isHe ? 'בדרך ללקוח' : 'Out for Delivery' },
      { val: 'delivered', label: isHe ? 'נמסר' : 'Delivered' },
      { val: 'cancelled', label: isHe ? 'בוטל' : 'Cancelled' }
    ];
    const paymentStatusOptions = [
      { val: 'unpaid', label: isHe ? 'לא שולם' : 'Unpaid' },
      { val: 'paid', label: isHe ? 'שולם' : 'Paid' },
      { val: 'refunded', label: isHe ? 'זוכה' : 'Refunded' }
    ];

    const borderSide = isHe ? 'border-right' : 'border-left';
    const activeNav = state.adminActiveNavSection || 'adminSecOverview';

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px;">
        <div>
          <span class="badge-authentic">${isHe ? 'פורטל ניהול מרכזי SUPABASE POSTGRESQL + RLS' : 'CENTRALISED SUPABASE POSTGRESQL + RLS ADMIN PORTAL'}</span>
          <h2 style="margin:4px 0 0;">${isHe ? 'דינו מרקט — לוח בקרה וניהול מלאי' : 'DINU MARKET Administration &amp; Inventory Dashboard'}</h2>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn-outline" onclick="app.exportProductsCsv()">${isHe ? 'ייצוא קטלוג ל-CSV' : 'Export Catalogue CSV'}</button>
          <button type="button" class="btn-outline" onclick="app.switchView('storefront')">${isHe ? 'חזרה לחנות ←' : '← Return to Storefront'}</button>
        </div>
      </div>

      <div class="admin-layout-with-nav">
        <aside id="adminSideNav" class="admin-side-nav" aria-label="${escapeHtml(tao('navTitle'))}">
          <div class="admin-side-nav-title">${escapeHtml(tao('navTitle'))}</div>
          <nav class="admin-side-nav-list">
            <button type="button" class="admin-side-nav-link ${activeNav === 'adminSecOverview' ? 'active' : ''}" data-section="adminSecOverview" onclick="app.scrollToAdminSection('adminSecOverview')">
              <span>📊</span><span>${escapeHtml(tao('navOverview'))}</span>
            </button>
            <button type="button" class="admin-side-nav-link ${activeNav === 'adminSecCatalogue' ? 'active' : ''}" data-section="adminSecCatalogue" onclick="app.scrollToAdminSection('adminSecCatalogue')">
              <span>📦</span><span>${escapeHtml(tao('navCatalogue'))}</span>
            </button>
            <button type="button" class="admin-side-nav-link ${activeNav === 'adminSecBackInStock' ? 'active' : ''}" data-section="adminSecBackInStock" onclick="app.scrollToAdminSection('adminSecBackInStock')">
              <span>✨</span><span>${escapeHtml(tao('navBackInStock'))}</span>
            </button>
            <button type="button" class="admin-side-nav-link ${activeNav === 'adminOrdersManagementPanel' ? 'active' : ''}" data-section="adminOrdersManagementPanel" onclick="app.scrollToAdminSection('adminOrdersManagementPanel')">
              <span>🧾</span><span>${escapeHtml(tao('navOrders'))}</span>
            </button>
            <button type="button" class="admin-side-nav-link ${activeNav === 'adminCustomerManagementRoot' ? 'active' : ''}" data-section="adminCustomerManagementRoot" onclick="app.scrollToAdminSection('adminCustomerManagementRoot')">
              <span>👥</span><span>${escapeHtml(tao('navCustomers'))}</span>
            </button>
            <button type="button" class="admin-side-nav-link ${activeNav === 'adminSecDeliveryZones' ? 'active' : ''}" data-section="adminSecDeliveryZones" onclick="app.scrollToAdminSection('adminSecDeliveryZones')">
              <span>🚚</span><span>${escapeHtml(tao('navDeliveryZones'))}</span>
            </button>
          </nav>
        </aside>

        <div class="admin-main-content">
      <!-- KPI Summary Cards -->
      <div id="adminSecOverview" class="trust-grid" style="margin-bottom:20px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));">
        <div class="card-panel" style="margin:0;${borderSide}:5px solid var(--brand-forest);">
          <div style="font-size:0.8rem;color:var(--text-secondary);">${isHe ? 'סה״כ הכנסות שנגבו (₪)' : 'Gross Captured Revenue (₪ ILS)'}</div>
          <div style="font-family:var(--font-heading);font-size:1.65rem;font-weight:900;color:var(--brand-forest);" dir="ltr">₪${Number(k.total_revenue_ils).toFixed(2)}</div>
        </div>
        <div class="card-panel" style="margin:0;${borderSide}:5px solid var(--brand-green);">
          <div style="font-size:0.8rem;color:var(--text-secondary);">${isHe ? 'מוצרים ומק״טים פעילים' : 'Active Products &amp; SKUs'}</div>
          <div style="font-family:var(--font-heading);font-size:1.65rem;font-weight:900;color:var(--brand-forest);">${k.total_products} (${k.authentic_photo_products} ${isHe ? 'תמונות מקור' : 'Real Photos'})</div>
        </div>
        <div class="card-panel" style="margin:0;${borderSide}:5px solid var(--brand-gold);">
          <div style="font-size:0.8rem;color:var(--text-secondary);">${isHe ? 'סה״כ הזמנות שטופלו' : 'Total Orders Processed'}</div>
          <div style="font-family:var(--font-heading);font-size:1.65rem;font-weight:900;color:var(--brand-forest);">${k.total_orders}</div>
        </div>
      </div>

      <!-- Centralised Supabase Architecture & Live Catalogue Diagnostics Banner -->
      <div class="card-panel" style="background:#F3F8F4;border:1.5px solid var(--brand-green);margin-bottom:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <strong>${isHe ? 'סנכרון חי מול Supabase ("products" + Storage "Product Images")' : 'Live Supabase Integration ("products" Table + "Product Images" Storage Bucket)'}</strong>
            <div style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;">
              ${isHe ? 'שורות שנקראו:' : 'Rows Retrieved:'} <strong>${data.supabase_diagnostics?.totalRowsRetrieved ?? data.products.length}</strong> •
              ${isHe ? 'תמונות Storage פעילות:' : 'Resolved Storage Images:'} <strong>${data.supabase_diagnostics?.resolvedImagesCount ?? 0}</strong> •
              ${isHe ? 'תמונות חסרות (Placeholder):' : 'Placeholder Images:'} <strong>${data.supabase_diagnostics?.missingImageProducts?.length ?? 0}</strong> •
              ${isHe ? 'מדינות לא מזוהות:' : 'Unrecognised Countries:'} <strong>${data.supabase_diagnostics?.unrecognisedCountryProducts?.length ?? 0}</strong> •
              ${isHe ? 'קטגוריות לא מזוהות:' : 'Unrecognised Categories:'} <strong>${data.supabase_diagnostics?.unrecognisedCategoryProducts?.length ?? 0}</strong>
            </div>
            ${data.supabase_diagnostics?.rlsLikelyBlockingAnonRead
        ? `<div style="margin-top:8px;padding:8px 12px;border-radius:8px;background:#FFF4E5;border:1px solid #F0B429;color:#7A4B00;font-size:0.82rem;">
                     <strong>RLS Notice:</strong> 0 rows were returned using the public/anon key. Apply <code dir="ltr">Website/supabase/migrations/007_products_rls_and_permissions.sql</code> in the Supabase SQL Editor to grant public read-only SELECT access on <code dir="ltr">public.products</code> (excluding <code dir="ltr">"Cost"</code>).
                   </div>`
        : ''
      }
          </div>
          <span class="badge-authentic">${isHe ? 'SUPABASE מקור אמת יחיד' : 'SINGLE SOURCE OF TRUTH ACTIVE'}</span>
        </div>
      </div>

      <!-- Module 1: Add New Product + Bulk CSV Import + Live Product Price, Promo & Inventory Manager -->
      <div id="adminSecCatalogue" class="card-panel admin-catalogue-panel">
        <!-- Area 1 (Stationary): Section Heading -->
        <div class="admin-catalogue-stationary-top">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
            <h3 style="margin:0;">${isHe ? 'ניהול קטלוג, מחירים, מבצעים ומלאי' : 'Catalog, Pricing, Promotions &amp; Inventory Management'}</h3>
            <div style="display:flex;gap:8px;align-items:center;">
              <label class="btn-outline" style="padding:6px 12px;font-size:0.8rem;cursor:pointer;">
                ${isHe ? 'ייבוא CSV מרוכז' : 'Bulk CSV Import'}
                <input type="file" accept=".csv" style="display:none;" onchange="app.importProductsCsv(event)" />
              </label>
              <button type="button" class="btn-outline" style="padding:6px 12px;font-size:0.8rem;" onclick="app.exportProductsCsv()">${isHe ? 'ייצוא CSV' : 'Export CSV'}</button>
            </div>
          </div>

          <!-- Area 2 (Stationary): Four Product Management Action Buttons -->
          <div class="admin-catalogue-actions">
          <button type="button" class="btn-primary" onclick="app.openAddNewProductSection()">
            ${isHe ? 'הוספת מוצר חדש' : 'Add a new product'}
          </button>
          <button
            type="button"
            id="adminEditProductBtn"
            class="btn-outline"
            ${state.adminSelectedProductId ? '' : 'disabled'}
            title="${state.adminSelectedProductId ? (isHe ? 'עריכת המוצר הנבחר' : 'Edit selected product') : (isHe ? 'בחרו מוצר מהרשימה כדי לערוך' : 'Select a product from the list to edit')}"
            onclick="app.openEditProductSection()"
          >
            ${isHe ? 'עריכת מוצר' : 'Edit a product'}
          </button>
          <button
            type="button"
            id="adminRemoveProductBtn"
            class="btn-outline"
            style="color:var(--brand-red);border-color:var(--brand-red);"
            ${state.adminSelectedProductId ? '' : 'disabled'}
            title="${state.adminSelectedProductId ? (isHe ? 'הסרת המוצר הנבחר' : 'Remove selected product') : (isHe ? 'בחרו מוצר מהרשימה כדי להסיר' : 'Select a product from the list to remove')}"
            onclick="app.openRemoveProductModal()"
          >
            ${isHe ? 'הסרת מוצר' : 'Remove a product'}
          </button>
          <button
            type="button"
            id="adminSearchProductBtn"
            class="btn-outline"
            style="display:inline-flex;align-items:center;gap:6px;"
            onclick="app.toggleAdminBarcodeSearch()"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <line x1="20" y1="20" x2="16.35" y2="16.35"></line>
            </svg>
            <span>${isHe ? 'חיפוש מוצר' : 'Search a product'}</span>
          </button>
          </div>
        </div>

        ${state.adminBarcodeSearchOpen || state.adminBarcodeFilter
        ? `
              <div id="adminBarcodeSearchWrap" class="admin-barcode-search-wrap">
                <div class="admin-barcode-search-row">
                  <div class="admin-barcode-search-input-box">
                    <input
                      type="text"
                      id="adminBarcodeSearchInput"
                      class="admin-barcode-search-input"
                      inputmode="numeric"
                      autocomplete="off"
                      dir="ltr"
                      aria-label="Search product by barcode"
                      aria-autocomplete="list"
                      aria-controls="adminBarcodeSearchDropdown"
                      placeholder="Enter product barcode..."
                      value="${escapeHtml(state.adminBarcodeSearchQuery)}"
                      onkeydown="app.onAdminBarcodeSearchKeyDown(event)"
                      oninput="app.onAdminBarcodeSearchInput(this)"
                    />
                    <div
                      id="adminBarcodeSearchDropdown"
                      class="admin-barcode-search-dropdown"
                      role="listbox"
                      style="display:${state.adminBarcodeSearchDropdownOpen && state.adminBarcodeSearchQuery ? 'block' : 'none'};"
                    ></div>
                  </div>
                  <button
                    type="button"
                    id="adminClearBarcodeSearchBtn"
                    class="btn-outline"
                    style="min-height:42px;white-space:nowrap;"
                    onclick="app.clearAdminBarcodeSearch()"
                  >✕ ${isHe ? 'נקה חיפוש' : 'Clear Search'}</button>
                </div>
                ${state.adminBarcodeFilter
          ? `
                      <div id="adminActiveBarcodeFilterPill" class="admin-active-barcode-pill">
                        <span>${isHe ? 'מציג מוצר לפי ברקוד:' : 'Filtered by barcode:'}</span>
                        <code dir="ltr">${escapeHtml(state.adminBarcodeFilter.barcode || state.adminBarcodeFilter.id)}</code>
                      </div>
                    `
          : ''
        }
              </div>
            `
        : ''
      }

        ${state.adminAddProductOpen || state.adminProductFormMode
        ? (() => {
          const np = state.adminNewProduct;
          const isEditMode = state.adminProductFormMode === 'edit';
          const locked = isEditMode ? Boolean(np.loading) : !np.barcodeVerified;
          const disabledAttr = locked ? 'disabled' : '';
          const barcodeCountryCustom =
            np.barcode_country && !FOUR_REGION_COUNTRIES.includes(np.barcode_country)
              ? np.barcode_country
              : '';
          const filteredWorld = np.worldCountryQuery
            ? WORLD_COUNTRIES.filter((c) => (c ?? '').toLowerCase().includes((np.worldCountryQuery ?? '').toLowerCase()))
            : WORLD_COUNTRIES;
          const cleanBcPreview = String(np.barcode || '').replace(/[^a-zA-Z0-9_-]/g, '');

          return `
                  <form id="adminAddProductForm" onsubmit="app.adminCreateProduct(event)" class="admin-add-product-panel">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
                      <h4 id="adminProductFormHeading" style="margin:0;font-size:1.15rem;">
                        ${isEditMode ? (isHe ? 'עריכת מוצר' : 'Edit Product') : (isHe ? 'הוספת מוצר חדש' : 'Add New Product')}
                      </h4>
                      ${isEditMode && state.adminEditingProductId
              ? `<span class="badge-authentic" dir="ltr">ID #${escapeHtml(String(state.adminEditingProductId))}</span>`
              : ''
            }
                    </div>

                    ${np.loading
              ? `<div style="padding:18px;text-align:center;color:var(--dm-muted);font-weight:600;">${isHe ? 'טוען פרטי מוצר מ-Supabase...' : 'Loading product details from Supabase...'}</div>`
              : ''
            }

                    ${np.error_message
              ? `<div id="adminProductFormError" role="alert" style="background:#FFF1F0;border:1px solid #FFCCC7;color:#A8071A;border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:0.88rem;font-weight:600;">${escapeHtml(np.error_message)}</div>`
              : ''
            }

                    <!-- Compulsory Barcode Input & Verification (in Add Mode) / Editable Barcode (in Edit Mode) -->
                    <div class="admin-barcode-row">
                      <div class="form-field" style="flex:1;min-width:220px;margin-bottom:0;">
                        <label for="admNewBarcode">${isHe ? 'ברקוד *' : 'Barcode *'}</label>
                        <input
                          type="text"
                          id="admNewBarcode"
                          dir="ltr"
                          required
                          ${np.loading ? 'disabled' : ''}
                          value="${escapeHtml(np.barcode)}"
                          placeholder="e.g., 8850206221110"
                          oninput="app.onAdminBarcodeInput(this.value)"
                          onkeydown="${isEditMode ? '' : "if(event.key==='Enter'){event.preventDefault();app.verifyAdminBarcode();}"}"
                        />
                      </div>
                      ${isEditMode
              ? ''
              : `
                            <button
                              type="button"
                              class="btn-primary"
                              style="min-height:44px;"
                              ${np.verifying ? 'disabled' : ''}
                              onclick="app.verifyAdminBarcode()"
                            >
                              ${np.verifying ? (isHe ? 'מאמת ברקוד...' : 'Verifying...') : isHe ? 'אימות ברקוד' : 'Verify Barcode'}
                            </button>
                            ${np.barcodeVerified
                ? `<span class="badge-authentic" style="align-self:center;">${isHe ? 'ברקוד מאומת' : 'BARCODE VERIFIED'}</span>`
                : ''
              }
                          `
            }
                    </div>

                    ${np.barcodeVerified && (np.unverified_fields?.length > 0 || np.sources?.length > 0 || np.ai_notice)
              ? `
                          <div style="background:#FFFFFF;border:1px solid var(--dm-line-strong);border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:0.82rem;">
                            ${np.ai_notice
                ? `<div style="color:#8A4B00;background:#FFF7E6;padding:6px 8px;border-radius:6px;margin-bottom:6px;"><strong>AI Notice:</strong> ${escapeHtml(np.ai_notice)}</div>`
                : ''
              }
                            ${np.unverified_fields?.length > 0
                ? `<div style="margin-bottom:4px;"><strong>${isHe ? 'שדות חסרים למילוי ידני:' : 'Unverified / Missing Fields (fill manually):'}</strong> ${escapeHtml(np.unverified_fields.join(', '))}</div>`
                : ''
              }
                            ${np.sources?.length > 0
                ? `<div><strong>${isHe ? 'מקורות:' : 'Supporting Sources:'}</strong> ${np.sources
                  .slice(0, 4)
                  .map(
                    (u, idx) =>
                      `<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer" style="margin-inline-end:8px;color:var(--dm-green);text-decoration:underline;">Source ${idx + 1}</a>`
                  )
                  .join('')}</div>`
                : ''
              }
                          </div>
                        `
              : ''
            }

                    <!-- All Remaining Fields (Greyed Out & Disabled Until Barcode Verified) -->
                    <div class="${locked ? 'admin-form-locked' : ''}" aria-disabled="${locked ? 'true' : 'false'}">
                      <div class="form-grid-2">
                        <div class="form-field">
                          <label for="admNewProductName">${isHe ? 'שם המוצר *' : 'Product Name *'}</label>
                          <input
                            type="text"
                            id="admNewProductName"
                            dir="ltr"
                            required
                            ${disabledAttr}
                            value="${escapeHtml(np.product_name)}"
                            oninput="state.adminNewProduct.product_name=this.value"
                          />
                        </div>
                        <div class="form-field">
                          <label for="admNewCategory">${isHe ? 'קטגוריה *' : 'Category *'}</label>
                          <input
                            type="text"
                            id="admNewCategory"
                            list="admCategorySuggestions"
                            required
                            ${disabledAttr}
                            value="${escapeHtml(np.category)}"
                            oninput="state.adminNewProduct.category=this.value"
                          />
                          <datalist id="admCategorySuggestions">
                            <option value="Sweets"></option>
                            <option value="Snacks"></option>
                            <option value="Pantry"></option>
                            <option value="Drinks"></option>
                            <option value="Canned &amp; Jarred Goods"></option>
                            <option value="Sauce &amp; Seasoning"></option>
                            <option value="Instant Foods"></option>
                          </datalist>
                        </div>
                      </div>

                      <div class="form-grid-2">
                        <div class="form-field">
                          <label for="admNewCountrySelect">${isHe ? 'ארץ מקור *' : 'Country of Origin *'}</label>
                          <select
                            id="admNewCountrySelect"
                            ${disabledAttr}
                            onchange="app.onAdminCountrySelectChange(this.value)"
                          >
                            <option value="" ${!np.countrySelectMode ? 'selected' : ''}>${isHe ? '-- בחירת מדינה --' : '-- Select Country --'}</option>
                            ${barcodeCountryCustom
              ? `<option value="${escapeHtml(barcodeCountryCustom)}" ${np.countrySelectMode === barcodeCountryCustom ? 'selected' : ''}>${escapeHtml(barcodeCountryCustom)}</option>`
              : ''
            }
                            <option value="India" ${np.countrySelectMode === 'India' ? 'selected' : ''}>India</option>
                            <option value="Thailand" ${np.countrySelectMode === 'Thailand' ? 'selected' : ''}>Thailand</option>
                            <option value="Sri Lanka" ${np.countrySelectMode === 'Sri Lanka' ? 'selected' : ''}>Sri Lanka</option>
                            <option value="Philippines" ${np.countrySelectMode === 'Philippines' ? 'selected' : ''}>Philippines</option>
                            <option value="Other" ${np.countrySelectMode === 'Other' ? 'selected' : ''}>Other</option>
                          </select>

                          ${np.countrySelectMode === 'Other'
              ? `
                                <div id="admWorldCountryBox" class="admin-world-country-box">
                                  <input
                                    type="text"
                                    id="admWorldCountryFilter"
                                    ${disabledAttr}
                                    value="${escapeHtml(np.worldCountryQuery)}"
                                    placeholder="${isHe ? 'הקלד לסינון מדינות...' : 'Type to filter world countries...'}"
                                    oninput="app.onAdminWorldCountryFilter(this.value)"
                                    autocomplete="off"
                                  />
                                  <div id="admWorldCountryList" class="admin-world-country-list" role="listbox">
                                    ${filteredWorld
                .map(
                  (c) => `
                                        <button
                                          type="button"
                                          class="admin-world-country-option ${np.country_of_origin === c ? 'selected' : ''}"
                                          onclick="app.selectAdminWorldCountry('${escapeHtml(c).replace(/'/g, "\\'")}')"
                                        >${escapeHtml(c)}</button>
                                      `
                )
                .join('')}
                                  </div>
                                </div>
                              `
              : ''
            }

                          ${np.country_of_origin
              ? `<div class="admin-country-readonly">${isHe ? 'מדינה נבחרת:' : 'Selected Country:'} ${escapeHtml(np.country_of_origin)}</div>`
              : ''
            }
                        </div>

                        <div class="form-field">
                          <label for="admNewSupplier">${isHe ? 'מותג' : 'Brand'}</label>
                          <input
                            type="text"
                            id="admNewSupplier"
                            ${disabledAttr}
                            value="${escapeHtml(np.supplier)}"
                            oninput="state.adminNewProduct.supplier=this.value"
                          />
                        </div>
                      </div>

                      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
                        <div class="form-field">
                          <label for="admNewPrice">${isHe ? 'מחיר מכירה (₪) *' : 'Price (₪) *'}</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            id="admNewPrice"
                            dir="ltr"
                            required
                            ${disabledAttr}
                            value="${escapeHtml(np.price)}"
                            oninput="state.adminNewProduct.price=this.value"
                            onblur="app.formatAdminFormDecimal('price', this)"
                          />
                        </div>
                        <div class="form-field">
                          <label for="admNewCost">${isHe ? 'עלות (₪) *' : 'Cost (₪) *'}</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            id="admNewCost"
                            dir="ltr"
                            required
                            ${disabledAttr}
                            value="${escapeHtml(np.cost)}"
                            oninput="state.adminNewProduct.cost=this.value"
                            onblur="app.formatAdminFormDecimal('cost', this)"
                          />
                        </div>
                        <div class="form-field">
                          <label for="admNewStock">${isHe ? 'כמות במלאי *' : 'Items in stock *'}</label>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            id="admNewStock"
                            dir="ltr"
                            required
                            ${disabledAttr}
                            value="${escapeHtml(np.items_in_stock)}"
                            oninput="state.adminNewProduct.items_in_stock=this.value"
                            onblur="app.formatAdminFormInteger('items_in_stock', this)"
                          />
                        </div>
                        <div class="form-field">
                          <label for="admNewSize">${isHe ? 'גודל' : 'Size'}</label>
                          <input
                            type="text"
                            id="admNewSize"
                            dir="ltr"
                            placeholder="e.g., 250 g, 330 ml"
                            ${disabledAttr}
                            value="${escapeHtml(np.volume_weight)}"
                            oninput="state.adminNewProduct.volume_weight=this.value"
                          />
                        </div>
                      </div>

                      <div class="form-field">
                        <label>${isHe ? 'תמונת מוצר (Image Link)' : 'Image Link (Drag & Drop or Upload from Computer / Cell Phone)'}</label>
                        <div
                          id="admNewImageDropzone"
                          class="admin-image-dropzone"
                          onclick="if(!state.adminNewProduct.barcodeVerified) return; document.getElementById('admNewImageFile').click();"
                          ondragover="app.handleAdminImageDragOver(event)"
                          ondragleave="app.handleAdminImageDragLeave(event)"
                          ondrop="app.handleAdminImageDrop(event)"
                        >
                          <input
                            type="file"
                            id="admNewImageFile"
                            accept="image/*"
                            style="display:none;"
                            ${disabledAttr}
                            onchange="app.handleAdminImageInputChange(event)"
                          />
                          ${np.image_data_url
              ? `
                                <img src="${np.image_data_url}" alt="Selected product preview" class="admin-image-preview" />
                                <div style="font-size:0.84rem;font-weight:700;color:var(--dm-green);">${escapeHtml(np.image_file_name)}</div>
                                <div style="font-size:0.78rem;color:var(--dm-muted);margin-top:2px;">
                                  Will upload to Supabase Bucket "Product Images" with barcode ${escapeHtml(cleanBcPreview)} in the filename.
                                </div>
                                ${isEditMode && np.existing_image_url
                ? `<div style="margin-top:8px;"><button type="button" class="btn-outline" style="padding:4px 10px;font-size:0.78rem;" onclick="app.restoreAdminProductImage(event)">${isHe ? 'חזור לתמונה הקיימת' : 'Keep Current Image'}</button></div>`
                : ''
              }
                              `
              : isEditMode && np.existing_image_url && !np.remove_image
                ? `
                                  <img src="${escapeHtml(np.existing_image_url)}" alt="Current product image" class="admin-image-preview" />
                                  <div style="font-size:0.84rem;font-weight:700;color:var(--dm-ink);">
                                    ${isHe ? 'תמונת מוצר נוכחית (תישמר ללא שינוי אלא אם תחליפו או תסירו אותה)' : 'Current product image (kept unchanged unless replaced or removed)'}
                                  </div>
                                  <div style="font-size:0.78rem;color:var(--dm-muted);margin-top:2px;">
                                    ${isHe ? 'גררו תמונה חדשה לכאן או לחצו כדי להחליף' : 'Drag & drop or click here to upload a replacement image'}
                                  </div>
                                  <div style="margin-top:8px;">
                                    <button type="button" class="btn-outline" style="padding:4px 10px;font-size:0.78rem;color:var(--brand-red);border-color:var(--brand-red);" onclick="app.removeAdminProductImage(event)">${isHe ? 'הסר תמונה' : 'Remove Image'}</button>
                                  </div>
                                `
                : isEditMode && np.remove_image
                  ? `
                                    <div style="font-weight:700;color:var(--brand-red);margin-bottom:4px;">
                                      ${isHe ? 'התמונה תוסר בעת השמירה' : 'Existing product image will be removed on Save'}
                                    </div>
                                    <div style="font-size:0.8rem;color:var(--dm-muted);margin-bottom:8px;">
                                      ${isHe ? 'לחצו או גררו כדי להעלות תמונה חלופית' : 'Click or drag & drop to upload a replacement image'}
                                    </div>
                                    ${np.existing_image_url
                    ? `<button type="button" class="btn-outline" style="padding:4px 10px;font-size:0.78rem;" onclick="app.restoreAdminProductImage(event)">${isHe ? 'בטל הסרה ושמור תמונה קיימת' : 'Keep Existing Image'}</button>`
                    : ''
                  }
                                  `
                  : `
                                    <div style="font-weight:700;color:var(--dm-ink);margin-bottom:4px;">
                                      ${isHe ? 'גררו תמונה לכאן או לחצו להעלאה ממחשב / טלפון נייד' : 'Drag & drop a product image here, or click to upload from computer or cell phone'}
                                    </div>
                                    <div style="font-size:0.8rem;color:var(--dm-muted);">PNG, JPG, WebP · Transparent backgrounds supported</div>
                                  `
            }
                        </div>
                      </div>

                      <div class="form-field">
                        <label for="admNewIngredients">${isHe ? 'רכיבים' : 'Ingredients'}</label>
                        <textarea
                          id="admNewIngredients"
                          rows="3"
                          style="width:100%;padding:10px;border:1.5px solid var(--dm-line-strong);border-radius:10px;font-family:inherit;font-size:0.9rem;"
                          ${disabledAttr}
                          oninput="state.adminNewProduct.ingredients=this.value"
                        >${escapeHtml(np.ingredients)}</textarea>
                      </div>
                    </div>

                    <div class="admin-form-footer-actions">
                      <button type="button" class="btn-outline" onclick="app.cancelAddNewProduct()">
                        ${isHe ? 'ביטול' : 'Cancel'}
                      </button>
                      <button type="submit" class="btn-primary" ${locked || np.saving ? 'disabled' : ''}>
                        ${np.saving ? (isHe ? 'שומר...' : 'Saving...') : isHe ? 'שמירה' : 'Save'}
                      </button>
                    </div>
                  </form>
                `;
        })()
        : ''
      }

        <!-- Area 3 (Stationary Column Headings) & Area 4 (Scrollable Product Data Rows, max 10 visible) -->
        <div
          id="adminCatalogueTableWrap"
          class="admin-catalogue-scroll-wrap ${sortedAdminProducts.length <= 10 ? 'no-vscroll' : ''}"
          style="${sortedAdminProducts.length > 10 ? 'height:584px;max-height:584px;overflow-y:auto;overflow-x:auto;' : 'height:auto;max-height:none;overflow-y:visible;overflow-x:auto;'}"
          onscroll="state.adminCatalogueScrollTop = this.scrollTop"
        >
          <table class="data-table admin-catalogue-table">
            <thead>
              <tr>
                <th style="width:42px;text-align:center;">${isHe ? 'בחירה' : 'Select'}</th>
                <th>${isHe ? 'ברקוד' : 'Barcode'}</th>
                <th>${isHe ? 'שם המוצר' : 'Product Name'}</th>
                <th>${isHe ? 'ארץ מקור' : 'Country of Origin'}</th>
                <th style="text-align:center;">${isHe ? 'מחיר (₪)' : 'Price (₪)'}</th>
                <th style="text-align:center;">${isHe ? 'מחיר מיוחד (₪)' : 'Special Price (₪)'}</th>
                <th style="text-align:center;">${isHe ? 'עלות (₪)' : 'Cost (₪)'}</th>
                <th style="text-align:center;">${isHe ? 'מלאי' : 'Items in Stock'}</th>
                <th>${isHe ? 'פעולות' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              ${sortedAdminProducts
        .map((p) => {
          const dispTitle = String(p.product_name || p.title || '');
          const dispBarcode = String(p.barcode || p.barcode_ean || '');
          const dispOrigin = String(p.country_of_origin || p.raw_country || '—');
          const dispBrand = String(p.brand || p.supplier || '');
          const dispCategory = String(p.category || p.raw_category || '');
          const baseRegularPrice = p.regular_price_ils !== undefined && p.regular_price_ils !== null ? p.regular_price_ils : (p.price_ils ?? 0);
          const baseSpecialPrice = p.special_price_ils !== undefined && p.special_price_ils !== null && Number(p.special_price_ils) > 0
            ? Number(p.special_price_ils).toFixed(2)
            : '';
          const baseCost = p.cost_ils !== undefined && p.cost_ils !== null ? p.cost_ils : (p.cost ?? 0);
          const rowId = String(p.id);
          const draft = state.adminRowDrafts[rowId] || null;
          const priceVal = draft && draft.price_ils !== undefined ? draft.price_ils : this.formatDecimal2(baseRegularPrice, '0.00');
          const specialPriceVal = draft && draft.special_price_ils !== undefined ? draft.special_price_ils : baseSpecialPrice;
          const costVal = draft && draft.cost_ils !== undefined ? draft.cost_ils : this.formatDecimal2(baseCost, '0.00');
          const stockVal = draft && draft.stock_quantity !== undefined ? draft.stock_quantity : this.formatInteger(p.stock_quantity, '0');
          const rowEval = this.evaluateAdminRowState(p, {
            price_ils: priceVal,
            special_price_ils: specialPriceVal,
            cost_ils: costVal,
            stock_quantity: stockVal
          });
          const isSavingRow = Boolean(state.adminRowSaving[rowId]);
          const rowErr = state.adminRowErrors[rowId] || rowEval.error || '';
          const saveDisabled = isSavingRow || !rowEval.isDirty || !rowEval.isValid;
          const isSelected = String(state.adminSelectedProductId || '') === rowId;
          return `
                  <tr
                    class="admin-product-row ${isSelected ? 'admin-product-row-selected' : ''}"
                    data-product-id="${escapeHtml(rowId)}"
                    onclick="app.selectAdminProductRow('${escapeHtml(rowId)}')"
                  >
                    <td style="text-align:center;" onclick="event.stopPropagation()">
                      <input
                        type="radio"
                        name="adminSelectedProduct"
                        aria-label="Select ${escapeHtml(dispTitle)}"
                        ${isSelected ? 'checked' : ''}
                        onclick="event.stopPropagation(); app.selectAdminProductRow('${escapeHtml(rowId)}')"
                      />
                    </td>
                    <td dir="ltr"><code>${escapeHtml(dispBarcode || rowId)}</code></td>
                    <td>
                      <strong>${escapeHtml(dispTitle)}</strong>
                      ${dispBrand || dispCategory
              ? `<div style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml([dispBrand, dispCategory].filter(Boolean).join(' · '))}</div>`
              : ''
            }
                      ${p.is_authentic_photo ? `<span class="badge-authentic" style="margin-top:3px;display:inline-block;">${isHe ? 'תמונה' : 'PHOTO'}</span>` : ''}
                      <div id="admRowErr_${escapeHtml(rowId)}" style="font-size:0.74rem;color:var(--brand-red);margin-top:3px;${rowErr ? '' : 'display:none;'}">${escapeHtml(rowErr)}</div>
                    </td>
                    <td>${escapeHtml(dispOrigin)}</td>
                    <td style="vertical-align:middle;text-align:center;" onclick="event.stopPropagation()">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        id="admPrice_${escapeHtml(rowId)}"
                        dir="ltr"
                        value="${escapeHtml(priceVal)}"
                        ${isSavingRow ? 'disabled' : ''}
                        oninput="app.onAdminRowFieldInput('${escapeHtml(rowId)}', 'price_ils', this.value)"
                        onblur="app.formatAdminRowFieldDecimal('${escapeHtml(rowId)}', 'price_ils', this)"
                        style="width:78px;height:32px;padding:4px 6px;box-sizing:border-box;text-align:center;"
                      />
                    </td>
                    <td style="vertical-align:middle;text-align:center;" onclick="event.stopPropagation()">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        id="admSpecialPrice_${escapeHtml(rowId)}"
                        dir="ltr"
                        placeholder="—"
                        aria-label="Special Price (₪)"
                        value="${escapeHtml(specialPriceVal)}"
                        ${isSavingRow ? 'disabled' : ''}
                        oninput="app.onAdminRowFieldInput('${escapeHtml(rowId)}', 'special_price_ils', this.value)"
                        onblur="app.formatAdminRowFieldDecimal('${escapeHtml(rowId)}', 'special_price_ils', this)"
                        style="width:78px;height:32px;padding:4px 6px;box-sizing:border-box;text-align:center;${specialPriceVal ? 'border-color:var(--dm-chili);color:var(--dm-chili);font-weight:700;' : ''}"
                      />
                    </td>
                    <td style="vertical-align:middle;text-align:center;" onclick="event.stopPropagation()">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        id="admCost_${escapeHtml(rowId)}"
                        dir="ltr"
                        value="${escapeHtml(costVal)}"
                        ${isSavingRow ? 'disabled' : ''}
                        oninput="app.onAdminRowFieldInput('${escapeHtml(rowId)}', 'cost_ils', this.value)"
                        onblur="app.formatAdminRowFieldDecimal('${escapeHtml(rowId)}', 'cost_ils', this)"
                        style="width:78px;height:32px;padding:4px 6px;box-sizing:border-box;text-align:center;"
                      />
                    </td>
                    <td style="vertical-align:middle;text-align:center;" onclick="event.stopPropagation()">
                      <input
                        type="number"
                        step="1"
                        min="0"
                        id="admStock_${escapeHtml(rowId)}"
                        dir="ltr"
                        value="${escapeHtml(stockVal)}"
                        ${isSavingRow ? 'disabled' : ''}
                        oninput="app.onAdminRowFieldInput('${escapeHtml(rowId)}', 'stock_quantity', this.value)"
                        onblur="app.formatAdminRowFieldInteger('${escapeHtml(rowId)}', 'stock_quantity', this)"
                        style="width:68px;height:32px;padding:4px 6px;box-sizing:border-box;text-align:center;"
                      />
                    </td>
                    <td style="vertical-align:middle;" onclick="event.stopPropagation()">
                      <button
                        type="button"
                        id="admRowSaveBtn_${escapeHtml(rowId)}"
                        class="btn-primary"
                        style="height:32px;padding:0 12px;font-size:0.78rem;min-width:68px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;"
                        ${saveDisabled ? 'disabled' : ''}
                        onclick="app.adminUpdateProduct('${escapeHtml(rowId)}')"
                      >${isSavingRow ? (isHe ? 'שומר...' : 'Saving...') : (isHe ? 'שמירה' : 'Save')}</button>
                    </td>
                  </tr>
                `;
        })
        .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Module 1B: Back in stock this week Management (Supabase public.back_in_stock_this_week + public.products) -->
      ${(() => {
        const bisData = data.back_in_stock || { items: [], total_count: 0 };
        const assignedItems = Array.isArray(bisData.items) ? bisData.items : [];
        const pendingItems = Array.isArray(state.adminBisPending) ? state.adminBisPending : [];
        const combinedRows = [...pendingItems, ...assignedItems];
        const totalAssignedCount = assignedItems.length;
        const selectedAssignedSet = new Set(state.adminBisSelectedIds || []);
        const hasPending = pendingItems.length > 0;
        const hasSelectedAssigned = state.adminBisSelectedIds.length > 0;

        return `
      <div id="adminSecBackInStock" class="card-panel admin-catalogue-panel">
        <div class="admin-catalogue-stationary-top">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
            <h3 id="adminBackInStockHeading" style="margin:0;">${escapeHtml(tbis('sectionTitle'))} (${totalAssignedCount} ${escapeHtml(tbis('productsWord'))})</h3>
          </div>

          <div class="admin-catalogue-actions">
            <button
              type="button"
              id="adminBisSearchBtn"
              class="btn-outline"
              style="display:inline-flex;align-items:center;gap:6px;"
              onclick="app.toggleAdminBisSearch()"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7"></circle>
                <line x1="20" y1="20" x2="16.35" y2="16.35"></line>
              </svg>
              <span>${escapeHtml(tbis('btnSearch'))}</span>
            </button>
            <button
              type="button"
              id="adminBisAddBtn"
              class="btn-primary"
              ${hasPending && !state.adminBisSaving ? '' : 'disabled'}
              onclick="app.adminBisAddPendingProducts()"
            >${escapeHtml(tbis('btnAdd'))}${hasPending ? ` (${pendingItems.length})` : ''}</button>
            <button
              type="button"
              id="adminBisRemoveBtn"
              class="btn-outline"
              style="color:var(--brand-red);border-color:var(--brand-red);"
              ${hasSelectedAssigned && !state.adminBisSaving ? '' : 'disabled'}
              onclick="app.adminBisOpenRemoveModal()"
            >${escapeHtml(tbis('btnRemove'))}${hasSelectedAssigned ? ` (${state.adminBisSelectedIds.length})` : ''}</button>
          </div>
        </div>

        ${
          state.adminBisSearchOpen
            ? `
              <div id="adminBisSearchPanel" class="admin-barcode-search-wrap">
                <div class="admin-barcode-search-row">
                  <div class="admin-barcode-search-input-box" style="max-width:520px;">
                    <input
                      type="text"
                      id="adminBisSearchInput"
                      class="admin-barcode-search-input"
                      autocomplete="off"
                      aria-label="${escapeHtml(tbis('btnSearch'))}"
                      placeholder="${escapeHtml(tbis('searchPlaceholder'))}"
                      value="${escapeHtml(state.adminBisSearchQuery)}"
                      oninput="app.onAdminBisSearchInput(this)"
                    />
                  </div>
                  <button
                    type="button"
                    class="btn-outline"
                    style="min-height:42px;white-space:nowrap;"
                    onclick="app.toggleAdminBisSearch()"
                  >${escapeHtml(tbis('btnCloseSearch'))}</button>
                </div>
                <div
                  id="adminBisSearchResultsBox"
                  style="margin-top:10px;max-height:240px;overflow-y:auto;background:#FFFFFF;border:1px solid var(--dm-line-strong);border-radius:10px;"
                ></div>
              </div>
            `
            : ''
        }

        ${
          hasPending
            ? `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:#FFFBEB;border:1px solid #F59E0B;color:#92400E;border-radius:10px;padding:8px 12px;margin-bottom:12px;font-size:0.84rem;font-weight:600;">
                <span>${escapeHtml(tbis('pendingNote', { count: pendingItems.length }))}</span>
                <button type="button" class="btn-outline" style="padding:4px 10px;font-size:0.78rem;" onclick="app.clearAdminBisPending()">${escapeHtml(tbis('btnClearPending'))}</button>
              </div>
            `
            : ''
        }

        ${
          combinedRows.length === 0
            ? `<div class="admin-orders-empty-state">${escapeHtml(tbis('emptyAssigned'))}</div>`
            : `
              <div
                id="adminBackInStockTableWrap"
                class="admin-catalogue-scroll-wrap ${combinedRows.length <= 10 ? 'no-vscroll' : ''}"
                style="${combinedRows.length > 10 ? 'height:584px;max-height:584px;overflow-y:auto;overflow-x:auto;' : 'height:auto;max-height:none;overflow-y:visible;overflow-x:auto;'}"
                onscroll="state.adminBisScrollTop = this.scrollTop"
              >
                <table class="data-table admin-catalogue-table admin-back-in-stock-table">
                  <thead>
                    <tr>
                      <th style="width:42px;text-align:center;">${escapeHtml(tbis('colSelect'))}</th>
                      <th>${escapeHtml(tbis('colBarcode'))}</th>
                      <th>${escapeHtml(tbis('colName'))}</th>
                      <th>${escapeHtml(tbis('colOrigin'))}</th>
                      <th style="text-align:center;">${escapeHtml(tbis('colPrice'))}</th>
                      <th style="text-align:center;">${escapeHtml(tbis('colSpecialPrice'))}</th>
                      <th style="text-align:center;">${escapeHtml(tbis('colCost'))}</th>
                      <th style="text-align:center;">${escapeHtml(tbis('colStock'))}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${combinedRows
                      .map((p) => {
                        const pid = String(p.product_id);
                        const isPending = Boolean(p._pending);
                        const isChecked = isPending ? true : selectedAssignedSet.has(pid);
                        const isOos = Number(p.stock_quantity || 0) <= 0;
                        return `
                          <tr class="${isPending ? 'admin-bis-row-pending' : isChecked ? 'admin-product-row-selected' : ''}">
                            <td style="text-align:center;">
                              <input
                                type="checkbox"
                                ${isChecked ? 'checked' : ''}
                                aria-label="Select ${escapeHtml(p.product_name)}"
                                onchange="${isPending ? `app.toggleAdminBisPending('${escapeHtml(pid)}')` : `app.toggleAdminBisSelectAssigned('${escapeHtml(pid)}')`}"
                              />
                            </td>
                            <td dir="ltr"><code>${escapeHtml(p.barcode || pid)}</code></td>
                            <td>
                              <strong>${escapeHtml(p.product_name)}</strong>
                              ${p.brand || p.category ? `<div style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml([p.brand, p.category].filter(Boolean).join(' · '))}</div>` : ''}
                              ${isPending ? `<span class="admin-bis-badge-pending">${escapeHtml(tbis('badgePending'))}</span>` : ''}
                              ${!isPending && isOos ? `<span class="admin-bis-badge-oos">${escapeHtml(tbis('badgeOosHidden'))}</span>` : ''}
                            </td>
                            <td>${escapeHtml(p.country_of_origin || '—')}</td>
                            <td dir="ltr" style="text-align:center;">₪${Number(p.price_ils || 0).toFixed(2)}</td>
                            <td dir="ltr" style="text-align:center;${p.special_price_ils ? 'color:var(--dm-chili);font-weight:700;' : 'color:var(--text-secondary);'}">
                              ${p.special_price_ils ? `₪${Number(p.special_price_ils).toFixed(2)}` : '—'}
                            </td>
                            <td dir="ltr" style="text-align:center;">₪${Number(p.cost_ils || 0).toFixed(2)}</td>
                            <td dir="ltr" style="text-align:center;font-weight:700;${isOos ? 'color:var(--brand-red);' : ''}">${Number(p.stock_quantity || 0)}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </div>
        `;
      })()}

      <!-- Module 2: Orders Management (Supabase public.orders + public.order_items) -->
      ${(() => {
        const allOrdersList = Array.isArray(data.orders) ? data.orders : [];
        const ordersHeadingText = tao('headingTitle');
        const isOrderFilterActive = Boolean(state.adminOrderActiveFilter);
        const displayedOrders = isOrderFilterActive
          ? Array.isArray(state.adminFilteredOrders)
            ? state.adminFilteredOrders
            : []
          : allOrdersList;
        const searchPlaceholder =
          state.adminOrderSearchBy === 'customer'
            ? tao('searchCustomerPlaceholder')
            : tao('searchOrderPlaceholder');

        return `
      <div class="card-panel admin-catalogue-panel" id="adminOrdersManagementPanel">
        <!-- Stationary Section Heading & Order Management Buttons -->
        <div class="admin-catalogue-stationary-top">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
            <h3 id="adminOrdersManagementHeading" style="margin:0;">${escapeHtml(ordersHeadingText)}</h3>
          </div>

          <div class="admin-catalogue-actions">
            <button
              type="button"
              id="adminSearchOrderBtn"
              class="btn-outline"
              style="display:inline-flex;align-items:center;gap:6px;"
              onclick="app.toggleAdminOrderSearch()"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7"></circle>
                <line x1="20" y1="20" x2="16.35" y2="16.35"></line>
              </svg>
              <span>${escapeHtml(tao('searchAnOrder'))}</span>
            </button>
            <button
              type="button"
              id="adminRefreshOrdersBtn"
              class="btn-outline"
              onclick="app.refreshAdminOrders()"
            >${escapeHtml(tao('refresh'))}</button>
          </div>
        </div>

        ${state.adminOrderSearchOpen || isOrderFilterActive
            ? `
              <div id="adminOrderSearchWrap" class="admin-barcode-search-wrap">
                <div class="admin-orders-search-controls">
                  <div class="admin-orders-search-by-wrap">
                    <label for="adminOrderSearchBy" class="admin-orders-search-by-label">${escapeHtml(tao('searchBy'))}</label>
                    <select
                      id="adminOrderSearchBy"
                      class="admin-orders-search-select"
                      onchange="app.onAdminOrderSearchByChange(this.value)"
                    >
                      <option value="order_number" ${state.adminOrderSearchBy === 'order_number' ? 'selected' : ''}>${escapeHtml(tao('orderNumberOption'))}</option>
                      <option value="customer" ${state.adminOrderSearchBy === 'customer' ? 'selected' : ''}>${escapeHtml(tao('customerOption'))}</option>
                    </select>
                  </div>

                  <div class="admin-barcode-search-input-box" style="flex:1;min-width:240px;max-width:480px;">
                    <label for="adminOrderSearchInput" class="admin-orders-search-by-label" style="display:block;margin-bottom:4px;">${escapeHtml(tao('searchLabel'))}</label>
                    <input
                      type="text"
                      id="adminOrderSearchInput"
                      class="admin-barcode-search-input"
                      autocomplete="off"
                      aria-label="${escapeHtml(tao('searchAnOrder'))}"
                      aria-autocomplete="list"
                      aria-controls="adminOrderSearchDropdown"
                      placeholder="${escapeHtml(searchPlaceholder)}"
                      value="${escapeHtml(state.adminOrderSearchQuery)}"
                      onkeydown="app.onAdminOrderSearchKeyDown(event)"
                      oninput="app.onAdminOrderSearchInput(this)"
                    />
                    <div
                      id="adminOrderSearchDropdown"
                      class="admin-barcode-search-dropdown"
                      role="listbox"
                      style="display:${state.adminOrderSearchDropdownOpen && state.adminOrderSearchQuery.trim() ? 'block' : 'none'};"
                    ></div>
                  </div>

                  <button
                    type="button"
                    id="adminClearOrderSearchBtn"
                    class="btn-outline"
                    style="min-height:42px;white-space:nowrap;"
                    onclick="app.clearAdminOrderSearch()"
                  >✕ ${escapeHtml(tao('clearSearch'))}</button>

                  <button
                    type="button"
                    id="adminCancelOrderSearchBtn"
                    class="btn-outline"
                    style="min-height:42px;white-space:nowrap;"
                    onclick="app.cancelAdminOrderSearch()"
                  >${escapeHtml(tao('cancel'))}</button>
                </div>

                ${isOrderFilterActive
              ? `
                      <div id="adminOrdersResultsCounter" class="admin-orders-results-pill">
                        <span>${escapeHtml(tao('showingMatching', { count: displayedOrders.length }))}</span>
                        <span>•</span>
                        <span>${escapeHtml(state.adminOrderActiveFilter.type === 'customer' ? tao('filteredByCustomer') : tao('filteredByOrder'))}: <strong>${escapeHtml(state.adminOrderActiveFilter.label || '')}</strong></span>
                      </div>
                    `
              : ''
            }
              </div>
            `
            : ''
          }

        ${displayedOrders.length === 0
            ? `<div id="adminOrdersEmptyState" class="admin-orders-empty-state">${escapeHtml(isOrderFilterActive ? tao('noMatchingOrders') : tao('noOrdersYet'))}</div>`
            : `<div
                id="adminOrdersTableWrap"
                class="admin-catalogue-scroll-wrap ${displayedOrders.length <= 10 ? 'no-vscroll' : ''}"
                style="${displayedOrders.length > 10 ? 'height:600px;max-height:600px;overflow-y:auto;overflow-x:auto;' : 'height:auto;max-height:none;overflow-y:visible;overflow-x:auto;'}"
                onscroll="state.adminOrdersScrollTop = this.scrollTop"
              >
                <table class="data-table admin-catalogue-table admin-orders-table">
                  <thead>
                    <tr>
                      <th>${escapeHtml(tao('colOrderNum'))}</th>
                      <th>${escapeHtml(tao('colCustomer'))}</th>
                      <th>${escapeHtml(tao('colItems'))}</th>
                      <th>${escapeHtml(tao('colTotal'))}</th>
                      <th>${escapeHtml(tao('colOrderStatus'))}</th>
                      <th>${escapeHtml(tao('colPaymentStatus'))}</th>
                      <th>${escapeHtml(tao('colActions'))}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${displayedOrders
              .map((o) => {
                const ordItems = o.order_items || o.items || [];
                const normStatus = String(o.status || 'pending').toLowerCase();
                const normPay = String(o.payment_status || 'unpaid').toLowerCase();
                const totalVal = Number(o.total_amount ?? o.total_ils ?? 0);
                return `
                        <tr>
                          <td dir="ltr">
                            <strong>${escapeHtml(o.order_number)}</strong><br/>
                            <span style="font-size:0.74rem;color:var(--text-secondary);">${o.created_at ? new Date(o.created_at).toLocaleString() : ''}</span>
                          </td>
                          <td>
                            <strong>${escapeHtml(o.customer_name)}</strong><br/>
                            <span style="font-size:0.75rem;" dir="ltr">${escapeHtml(o.customer_email)}</span>
                            ${o.customer_phone ? `<br/><span style="font-size:0.74rem;color:var(--text-secondary);" dir="ltr">${escapeHtml(o.customer_phone)}</span>` : ''}
                          </td>
                          <td style="font-size:0.78rem;max-width:240px;">
                            ${ordItems.length === 0
                    ? '—'
                    : ordItems
                      .map(
                        (it) =>
                          `<div>${escapeHtml(it.product_name || it.title || '')} × ${it.quantity} (₪${Number(it.unit_price ?? it.unit_price_ils ?? 0).toFixed(2)})</div>`
                      )
                      .join('')
                  }
                          </td>
                          <td dir="ltr">
                            <strong>₪${totalVal.toFixed(2)}</strong>
                            ${o.stock_deducted ? `<div style="font-size:0.7rem;color:var(--dm-green);font-weight:700;">${escapeHtml(tao('stockDeducted'))}</div>` : ''}
                          </td>
                          <td style="vertical-align:middle;">
                            <select id="admOrdStatus_${escapeHtml(o.id)}" style="height:32px;padding:4px 6px;box-sizing:border-box;">
                              ${orderStatusOptions
                    .map((st) => `<option value="${escapeHtml(st.val)}" ${normStatus === st.val ? 'selected' : ''}>${escapeHtml(st.label)}</option>`)
                    .join('')}
                            </select>
                          </td>
                          <td style="vertical-align:middle;">
                            <select id="admOrdPay_${escapeHtml(o.id)}" style="height:32px;padding:4px 6px;box-sizing:border-box;">
                              ${paymentStatusOptions
                    .map((ps) => `<option value="${escapeHtml(ps.val)}" ${normPay === ps.val ? 'selected' : ''}>${escapeHtml(ps.label)}</option>`)
                    .join('')}
                            </select>
                          </td>
                          <td style="vertical-align:middle;white-space:nowrap;">
                            <div style="display:inline-flex;gap:6px;align-items:center;">
                              <button type="button" class="btn-primary" style="height:32px;padding:0 10px;font-size:0.75rem;display:inline-flex;align-items:center;justify-content:center;" onclick="app.adminUpdateOrderStatus('${escapeHtml(o.id)}')">${escapeHtml(tao('btnUpdate'))}</button>
                              ${normPay !== 'refunded'
                    ? `<button type="button" class="btn-red" style="height:32px;padding:0 10px;font-size:0.75rem;display:inline-flex;align-items:center;justify-content:center;" onclick="app.adminRefundOrder('${escapeHtml(o.id)}')">${escapeHtml(tao('btnRefund'))}</button>`
                    : ''
                  }
                            </div>
                          </td>
                        </tr>
                      `;
              })
              .join('')}
                  </tbody>
                </table>
              </div>`
          }
      </div>
        `;
      })()}

      <!-- Module 2B: Customer Account Management (Supabase Auth + public.customers) -->
      <div id="adminCustomerManagementRoot"></div>

      <!-- Module 3: Israeli Delivery Zones -->
      <div id="adminSecDeliveryZones" class="card-panel">
        <h3>${isHe ? 'אזורי משלוח ותעריפים בישראל' : 'Configurable Israeli Domestic Delivery Zones'}</h3>
        <table class="data-table">
          <thead>
            <tr>
              <th>${isHe ? 'אזור חלוקה' : 'Zone'}</th>
              <th>${isHe ? 'משלוח רגיל (₪)' : 'Standard (₪)'}</th>
              <th>${isHe ? 'לוקר / נק׳ איסוף (₪)' : 'Locker (₪)'}</th>
              <th>${isHe ? 'משלוח חינם מעל (₪)' : 'Free Over (₪)'}</th>
              <th>${isHe ? 'שמירה' : 'Save'}</th>
            </tr>
          </thead>
          <tbody>
            ${data.shipping_zones
        .map(
          (z) => `
                <tr>
                  <td><strong>${escapeHtml(isHe ? z.name_he : z.name_en)}</strong><br/><span style="font-size:0.75rem;color:var(--text-secondary);">${escapeHtml(isHe ? z.name_en : z.name_he)}</span></td>
                  <td><input type="number" id="zStd_${escapeHtml(z.zone_code)}" dir="ltr" value="${z.standard_rate_ils}" style="width:60px;padding:4px;" /></td>
                  <td><input type="number" id="zLoc_${escapeHtml(z.zone_code)}" dir="ltr" value="${z.locker_rate_ils}" style="width:60px;padding:4px;" /></td>
                  <td><input type="number" id="zFree_${escapeHtml(z.zone_code)}" dir="ltr" value="${z.free_threshold_ils}" style="width:68px;padding:4px;" /></td>
                  <td><button type="button" class="btn-outline" style="padding:4px 8px;font-size:0.75rem;" onclick="app.adminSaveZone('${escapeHtml(z.zone_code)}')">${isHe ? 'שמירה' : 'Save'}</button></td>
                </tr>
              `
        )
        .join('')}
          </tbody>
        </table>
      </div>
        </div>
      </div>
    `;

    // Sync exact 10-row visible scroll height & restore/reset scroll position (Catalogue, Back in stock & Orders)
    this.syncAdminCatalogueScrollContainer();
    this.syncAdminBackInStockScrollContainer();
    this.syncAdminOrdersScrollContainer();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        this.syncAdminCatalogueScrollContainer();
        this.syncAdminBackInStockScrollContainer();
        this.syncAdminOrdersScrollContainer();
      });
    }
    setTimeout(() => {
      this.syncAdminCatalogueScrollContainer();
      this.syncAdminBackInStockScrollContainer();
      this.syncAdminOrdersScrollContainer();
    }, 180);

    const nextBisWrap = document.getElementById('adminBackInStockTableWrap');
    if (nextBisWrap) {
      if (state.adminResetBisScroll) {
        nextBisWrap.scrollTop = 0;
        state.adminBisScrollTop = 0;
        state.adminResetBisScroll = false;
      } else if (state.adminBisScrollTop > 0) {
        nextBisWrap.scrollTop = state.adminBisScrollTop;
      }
    }
    if (state.adminBisSearchOpen) {
      this.renderAdminBisSearchResultsDom();
    }
    const nextWrap = document.getElementById('adminCatalogueTableWrap');
    if (nextWrap) {
      if (state.adminResetCatalogueScroll) {
        nextWrap.scrollTop = 0;
        state.adminCatalogueScrollTop = 0;
        state.adminResetCatalogueScroll = false;
      } else if (state.adminCatalogueScrollTop > 0) {
        nextWrap.scrollTop = state.adminCatalogueScrollTop;
      }
    }

    const nextOrdWrap = document.getElementById('adminOrdersTableWrap');
    if (nextOrdWrap) {
      if (state.adminResetOrdersScroll) {
        nextOrdWrap.scrollTop = 0;
        state.adminOrdersScrollTop = 0;
        state.adminResetOrdersScroll = false;
      } else if (state.adminOrdersScrollTop > 0) {
        nextOrdWrap.scrollTop = state.adminOrdersScrollTop;
      }
    }

    if (state.adminOrderSearchOpen && state.adminOrderSearchDropdownOpen && state.adminOrderSearchQuery.trim()) {
      this.renderAdminOrderSearchDropdown();
    }

    // Mount / refresh Customer Account Management section
    window.state = state;
    window.apiFetch = apiFetch;
    window.showToast = showToast;
    if (window.adminCustomers) {
      window.adminCustomers.render();
      if (!this._adminCustomersLoadedOnce) {
        this._adminCustomersLoadedOnce = true;
        window.adminCustomers.load({ silent: true });
      }
    }
  },

  async adminCreateProduct(e) {
    e.preventDefault();
    const np = state.adminNewProduct;
    if (np.saving) return;

    const isEditMode = state.adminProductFormMode === 'edit' && Boolean(state.adminEditingProductId);
    const trimmedBarcode = String(np.barcode || '').trim();
    const trimmedName = String(np.product_name || '').trim();
    const trimmedCategory = String(np.category || '').trim();

    if (!isEditMode && (!np.barcodeVerified || !trimmedBarcode)) {
      this.showAdminPopup('Re-enter the barcode', () => document.getElementById('admNewBarcode')?.focus());
      return;
    }
    if (!trimmedBarcode) {
      np.error_message = 'Barcode is required.';
      this.renderAdminViewFromData(state.adminData);
      showToast(np.error_message);
      return;
    }
    if (!trimmedName) {
      np.error_message = 'Product Name is required.';
      this.renderAdminViewFromData(state.adminData);
      showToast(np.error_message);
      return;
    }
    if (!trimmedCategory) {
      np.error_message = 'Category is required.';
      this.renderAdminViewFromData(state.adminData);
      showToast(np.error_message);
      return;
    }
    if (!np.country_of_origin) {
      np.error_message = 'Please select a Country of Origin from the drop-down.';
      this.renderAdminViewFromData(state.adminData);
      showToast(np.error_message);
      return;
    }

    np.error_message = '';
    np.saving = true;
    this.renderAdminViewFromData(state.adminData);

    const payload = {
      barcode: trimmedBarcode,
      product_name: trimmedName,
      category: trimmedCategory,
      country_of_origin: np.country_of_origin,
      brand: np.supplier,
      supplier: np.supplier,
      price: this.formatDecimal2(np.price, '0.00'),
      cost: this.formatDecimal2(np.cost, '0.00'),
      items_in_stock: parseInt(this.formatInteger(np.items_in_stock, '0'), 10),
      volume_weight: String(np.volume_weight || '').trim(),
      image_data_url: np.image_data_url || '',
      image_file_name: np.image_file_name || '',
      image_link: np.image_link || '',
      remove_image: Boolean(np.remove_image),
      ingredients: np.ingredients || ''
    };

    try {
      const endpoint = isEditMode
        ? `/api/admin/products/${encodeURIComponent(state.adminEditingProductId)}`
        : '/api/admin/products';
      const method = isEditMode ? 'PATCH' : 'POST';

      const res = await apiFetch(endpoint, {
        method,
        body: JSON.stringify(payload)
      });

      showToast(isEditMode ? 'Product updated successfully.' : (res.message || 'Product saved to Supabase!'));
      state.adminAddProductOpen = false;
      state.adminProductFormMode = null;
      state.adminEditingProductId = null;
      state.adminProductSnapshot = null;
      this.resetAdminNewProductState();

      const allData = await apiFetch('/api/products?limit=0&refresh=1');
      state.allProducts = allData.products || [];
      this.renderHomepageSections();
      await this.loadAndRenderAdminView({ preserveAddForm: false });
      this.loadProducts({ refresh: true });
    } catch (err) {
      np.saving = false;
      np.error_message = err.message || 'Failed to save product changes. Please try again.';
      this.renderAdminViewFromData(state.adminData);
      showToast(np.error_message);
    }
  },

  evaluateAdminRowState(product, draftValues) {
    const baseRegularPrice = Number(product?.regular_price_ils !== undefined && product?.regular_price_ils !== null ? product.regular_price_ils : (product?.price_ils ?? 0));
    const baseSpecialRaw = product?.special_price_ils !== undefined && product?.special_price_ils !== null && Number(product.special_price_ils) > 0
      ? Number(product.special_price_ils).toFixed(2)
      : '';
    const baseCostRaw = product?.cost_ils !== undefined && product?.cost_ils !== null ? product.cost_ils : (product?.cost ?? 0);
    const baseCost = baseCostRaw === '' || baseCostRaw === null ? 0 : Number(baseCostRaw);
    const baseStock = Number(product?.stock_quantity ?? 0);

    const priceStr = String(draftValues.price_ils ?? '').trim();
    const specialStr = String(draftValues.special_price_ils ?? '').trim();
    const costStr = String(draftValues.cost_ils ?? '').trim();
    const stockStr = String(draftValues.stock_quantity ?? '').trim();

    const patch = {};
    let error = '';

    // Validate Regular Selling Price (2 decimal places)
    const parsedPrice = priceStr === '' ? NaN : Number(priceStr);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      error = 'Price must be a valid non-negative number.';
    } else if (parsedPrice.toFixed(2) !== baseRegularPrice.toFixed(2)) {
      patch.price_ils = parsedPrice.toFixed(2);
    }

    // Validate Special Price (optional: empty/0 clears special price to NULL, positive overrides regular price)
    if (!error) {
      if (specialStr === '') {
        if (baseSpecialRaw !== '') {
          patch.special_price_ils = null;
        }
      } else {
        const parsedSpecial = Number(specialStr);
        if (!Number.isFinite(parsedSpecial) || parsedSpecial < 0) {
          error = 'Special Price must be a valid non-negative number.';
        } else if (parsedSpecial === 0) {
          if (baseSpecialRaw !== '') {
            patch.special_price_ils = null;
          }
        } else if (parsedSpecial.toFixed(2) !== baseSpecialRaw) {
          patch.special_price_ils = parsedSpecial.toFixed(2);
        }
      }
    }

    // Validate Cost Price (2 decimal places)
    if (!error) {
      const parsedCost = costStr === '' ? 0 : Number(costStr);
      if (!Number.isFinite(parsedCost) || parsedCost < 0) {
        error = 'Cost must be a valid non-negative number.';
      } else if (parsedCost.toFixed(2) !== baseCost.toFixed(2)) {
        patch.cost = parsedCost.toFixed(2);
      }
    }

    // Validate Inventory Quantity (non-negative integer)
    if (!error) {
      const parsedStock = stockStr === '' ? NaN : Number(stockStr);
      if (!Number.isFinite(parsedStock) || !Number.isInteger(parsedStock) || parsedStock < 0) {
        error = 'Items in stock must be a valid non-negative integer.';
      } else if (parsedStock !== Math.round(baseStock)) {
        patch.stock_quantity = parsedStock;
      }
    }

    return {
      isDirty: Object.keys(patch).length > 0,
      isValid: !error,
      error,
      patch
    };
  },

  onAdminRowFieldInput(id, field, value) {
    const rowId = String(id || '').trim();
    if (!rowId) return;
    const product = (state.adminData?.products || []).find((p) => String(p.id) === rowId);
    if (!product) return;

    const baseRegularPrice = product.regular_price_ils !== undefined && product.regular_price_ils !== null ? product.regular_price_ils : (product.price_ils ?? 0);
    const baseSpecialPrice = product.special_price_ils !== undefined && product.special_price_ils !== null && Number(product.special_price_ils) > 0
      ? Number(product.special_price_ils).toFixed(2)
      : '';
    const baseCost = product.cost_ils !== undefined && product.cost_ils !== null ? product.cost_ils : (product.cost ?? 0);
    if (!state.adminRowDrafts[rowId]) {
      state.adminRowDrafts[rowId] = {
        price_ils: this.formatDecimal2(baseRegularPrice, '0.00'),
        special_price_ils: baseSpecialPrice,
        cost_ils: this.formatDecimal2(baseCost, '0.00'),
        stock_quantity: this.formatInteger(product.stock_quantity, '0')
      };
    }
    state.adminRowDrafts[rowId][field] = value;
    delete state.adminRowErrors[rowId];

    const evalState = this.evaluateAdminRowState(product, state.adminRowDrafts[rowId]);
    if (!evalState.isDirty && evalState.isValid) {
      delete state.adminRowDrafts[rowId];
    }

    const btn = document.getElementById(`admRowSaveBtn_${rowId}`);
    if (btn) {
      btn.disabled = Boolean(state.adminRowSaving[rowId]) || !evalState.isDirty || !evalState.isValid;
    }
    const errEl = document.getElementById(`admRowErr_${rowId}`);
    if (errEl) {
      if (evalState.error) {
        errEl.textContent = evalState.error;
        errEl.style.display = 'block';
      } else {
        errEl.textContent = '';
        errEl.style.display = 'none';
      }
    }
  },

  async adminUpdateProduct(id) {
    const rowId = String(id || '').trim();
    if (!rowId || state.adminRowSaving[rowId]) return;

    const product = (state.adminData?.products || []).find((p) => String(p.id) === rowId);
    if (!product) return;

    const priceInput = document.getElementById(`admPrice_${rowId}`);
    const specialPriceInput = document.getElementById(`admSpecialPrice_${rowId}`);
    const costInput = document.getElementById(`admCost_${rowId}`);
    const stockInput = document.getElementById(`admStock_${rowId}`);
    const baseRegular = product.regular_price_ils !== undefined && product.regular_price_ils !== null ? product.regular_price_ils : (product.price_ils ?? 0);
    const baseSpecial = product.special_price_ils !== undefined && product.special_price_ils !== null && Number(product.special_price_ils) > 0
      ? Number(product.special_price_ils).toFixed(2)
      : '';
    const draftValues = {
      price_ils: priceInput ? priceInput.value : state.adminRowDrafts[rowId]?.price_ils ?? this.formatDecimal2(baseRegular, '0.00'),
      special_price_ils: specialPriceInput ? specialPriceInput.value : state.adminRowDrafts[rowId]?.special_price_ils ?? baseSpecial,
      cost_ils: costInput ? costInput.value : state.adminRowDrafts[rowId]?.cost_ils ?? this.formatDecimal2(product.cost_ils, '0.00'),
      stock_quantity: stockInput ? stockInput.value : state.adminRowDrafts[rowId]?.stock_quantity ?? this.formatInteger(product.stock_quantity, '0')
    };

    const evalState = this.evaluateAdminRowState(product, draftValues);
    if (!evalState.isValid) {
      state.adminRowErrors[rowId] = evalState.error;
      this.renderAdminViewFromData(state.adminData);
      showToast(evalState.error);
      return;
    }
    if (!evalState.isDirty) {
      return;
    }

    state.adminRowDrafts[rowId] = draftValues;
    state.adminRowSaving[rowId] = true;
    delete state.adminRowErrors[rowId];
    this.renderAdminViewFromData(state.adminData);

    try {
      const res = await apiFetch(`/api/admin/products/${encodeURIComponent(rowId)}`, {
        method: 'PATCH',
        body: JSON.stringify(evalState.patch)
      });

      const confirmed = res?.product;
      delete state.adminRowDrafts[rowId];
      delete state.adminRowSaving[rowId];
      delete state.adminRowErrors[rowId];

      // Update local admin row immediately with confirmed Supabase record
      if (confirmed && state.adminData && Array.isArray(state.adminData.products)) {
        const idx = state.adminData.products.findIndex((p) => String(p.id) === rowId);
        if (idx !== -1) {
          state.adminData.products[idx] = confirmed;
        }
      }
      if (confirmed && state.adminBarcodeFilter && String(state.adminBarcodeFilter.id) === rowId) {
        state.adminBarcodeFilter.product = confirmed;
        state.adminBarcodeFilter.barcode = String(confirmed.barcode || confirmed.barcode_ean || state.adminBarcodeFilter.barcode || '');
      }

      showToast('Product updated successfully.');

      // Synchronise customer-facing catalogue, country/category/search views, cart & checkout pricing
      await apiFetch('/api/catalogue/revalidate', { method: 'POST' }).catch(() => { });
      const [allData, cartData] = await Promise.all([
        apiFetch('/api/products?limit=0&refresh=1'),
        apiFetch('/api/cart').catch(() => null)
      ]);
      state.allProducts = allData.products || [];
      if (cartData?.cart) {
        state.cart = cartData.cart;
        this.updateHeaderState();
        this.renderCartDrawer();
      }
      this.renderHomepageSections();
      await this.loadAndRenderAdminView({ preserveAddForm: Boolean(state.adminProductFormMode) });
      this.loadProducts({ refresh: true });
    } catch (err) {
      console.error('[Admin Row Update Failed]', { productId: rowId, message: err?.message });
      delete state.adminRowSaving[rowId];
      const detail = err?.message ? String(err.message) : '';
      const displayErr = detail.startsWith('Failed to update product.')
        ? detail
        : detail
          ? `Failed to update product. Please try again. (${detail})`
          : 'Failed to update product. Please try again.';
      state.adminRowErrors[rowId] = displayErr;
      this.renderAdminViewFromData(state.adminData);
      showToast(displayErr);
    }
  },

  async adminArchiveProduct(id) {
    try {
      await apiFetch(`/api/admin/products/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'archived' })
      });
      showToast('Product archived from active storefront.');
      const allData = await apiFetch('/api/products?limit=0&refresh=1');
      state.allProducts = allData.products || [];
      this.renderHomepageSections();
      await this.loadAndRenderAdminView({ preserveAddForm: false });
      this.loadProducts({ refresh: true });
    } catch (err) {
      showToast(err.message);
    }
  },

  exportProductsCsv() {
    const sourceProducts = state.adminData?.products?.length ? state.adminData.products : state.allProducts;
    const prods = [...sourceProducts].sort((a, b) =>
      String(a.product_name || a.title || '').localeCompare(String(b.product_name || b.title || ''), undefined, {
        sensitivity: 'base',
        numeric: true
      })
    );
    const header = ['barcode', 'product_name', 'brand', 'country_of_origin', 'category', 'price_ils', 'cost_ils', 'stock_quantity'];
    const rows = prods.map((p) => {
      const record = {
        barcode: p.barcode || p.barcode_ean || '',
        product_name: p.product_name || p.title || '',
        brand: p.brand || p.supplier || '',
        country_of_origin: p.country_of_origin || p.raw_country || '',
        category: p.category || p.raw_category || '',
        price_ils: p.price_ils ?? 0,
        cost_ils: p.cost_ils ?? p.cost ?? '',
        stock_quantity: p.stock_quantity ?? 0
      };
      return header.map((k) => `"${String(record[k] ?? '').replace(/"/g, '""')}"`).join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dinu-market-catalogue.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported DINU MARKET product catalogue from Supabase to CSV.');
  },

  importProductsCsv(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = String(ev.target?.result || '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        showToast('CSV file contains no product rows.');
        return;
      }
      let imported = 0;
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        if (cols.length >= 7 && cols[1]) {
          await apiFetch('/api/admin/products', {
            method: 'POST',
            body: JSON.stringify({
              sku: cols[0] || undefined,
              title: cols[1],
              vendor_brand: cols[2] || "Haldiram's",
              region_slug: cols[3] || 'india',
              category_slug: cols[4] || 'snacks',
              size_label: cols[5] || '250g',
              price_ils: Number(cols[6] || 19.9),
              stock_quantity: Number(cols[7] || 25)
            })
          });
          imported++;
        }
      }
      const allData = await apiFetch('/api/products?limit=0&refresh=1');
      state.allProducts = allData.products || [];
      this.renderHomepageSections();
      await this.loadAndRenderAdminView({ preserveAddForm: false });
      this.loadProducts({ refresh: true });
      showToast(`Imported ${imported} product(s) from CSV into catalogue.`);
    };
    reader.readAsText(file);
  },

  async adminUpdateOrderStatus(orderId) {
    try {
      const status = document.getElementById(`admOrdStatus_${orderId}`)?.value || 'pending';
      const payment_status = document.getElementById(`admOrdPay_${orderId}`)?.value || undefined;
      const tracking_number = document.getElementById(`admOrdTrack_${orderId}`)?.value || '';

      if (this.isSupabaseAuthed() && state.user?.role === 'admin') {
        const patch = { status, updated_at: new Date().toISOString() };
        if (payment_status) patch.payment_status = payment_status;
        const { error } = await state.sbClient.from('orders').update(patch).eq('id', orderId);
        if (error) throw new Error(error.message);
        showToast(`Order updated (status: ${status}${payment_status ? `, payment: ${payment_status}` : ''}).`);
      } else {
        const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status, payment_status, tracking_number })
        });
        showToast(res.message);
      }

      // Refresh catalogue so any automatic DB stock deduction on public.products is reflected immediately
      const allData = await apiFetch('/api/products?limit=0&refresh=1').catch(() => null);
      if (allData?.products) state.allProducts = allData.products;
      await this.refreshAdminOrders();
    } catch (err) {
      showToast(err.message);
    }
  },

  async adminRefundOrder(orderId) {
    try {
      if (this.isSupabaseAuthed() && state.user?.role === 'admin') {
        const { error } = await state.sbClient
          .from('orders')
          .update({ status: 'cancelled', payment_status: 'refunded', updated_at: new Date().toISOString() })
          .eq('id', orderId);
        if (error) throw new Error(error.message);
      } else {
        await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'cancelled', payment_status: 'refunded' })
        });
      }
      showToast('Order marked refunded / cancelled.');
      await this.refreshAdminOrders();
    } catch (err) {
      showToast(err.message);
    }
  },

  async adminSaveZone(zoneCode) {
    try {
      const standard_rate_ils = Number(document.getElementById(`zStd_${zoneCode}`).value);
      const locker_rate_ils = Number(document.getElementById(`zLoc_${zoneCode}`).value);
      const free_threshold_ils = Number(document.getElementById(`zFree_${zoneCode}`).value);
      const res = await apiFetch(`/api/admin/shipping-zones/${encodeURIComponent(zoneCode)}`, {
        method: 'PATCH',
        body: JSON.stringify({ standard_rate_ils, locker_rate_ils, free_threshold_ils })
      });
      showToast(res.message);
      const boot = await apiFetch('/api/bootstrap');
      state.shippingZones = boot.shipping_zones || [];
      this.syncLiveDeliveryBanner();
      this.loadAndRenderAdminView();
    } catch (err) {
      showToast(err.message);
    }
  },

  // =========================================================================
  // STORE POLICY, ABOUT, CONTACT & FAQ MODALS (Section 5K)
  // =========================================================================
  showPolicyModal(type) {
    state.activePolicyModalType = type;
    state.activeAuthModalMode = null;
    const bd = document.getElementById('genericModalBackdrop');
    const content = document.getElementById('genericModalContent');
    if (!bd || !content) return;
    const { email, phoneDisplay, cutoff, freeThreshold } = getSupportDetails();
    const waUrl = getWhatsAppUrl();
    const lang = normalizeLanguageCode(state.lang || 'en');
    const isRtl = lang === 'he';
    const eEmail = escapeHtml(email);
    const ePhone = escapeHtml(phoneDisplay);
    const eCutoff = escapeHtml(cutoff);
    const eFree = escapeHtml(String(freeThreshold));
    const eWa = escapeHtml(waUrl);

    const shippingRowsHtml = (colZone, colStd, colLoc, colEst, defaultDays) => `
      <table class="data-table">
        <thead><tr><th>${escapeHtml(colZone)}</th><th>${escapeHtml(colStd)}</th><th>${escapeHtml(colLoc)}</th><th>${escapeHtml(colEst)}</th></tr></thead>
        <tbody>
          ${(state.shippingZones || [])
            .map(
              (z) =>
                `<tr><td><strong>${escapeHtml(isRtl ? z.name_he : z.name_en)}</strong> (${escapeHtml(isRtl ? z.name_en : z.name_he)})</td><td dir="ltr">₪${z.standard_rate_ils}</td><td dir="ltr">₪${z.locker_rate_ils}</td><td>${escapeHtml(z.estimated_days || defaultDays)}</td></tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    const closeLabels = {
      en: 'Close',
      he: 'סגירה',
      tl: 'Isara',
      th: 'ปิด',
      hi: 'बंद करें',
      si: 'වසන්න'
    };

    const localizedPolicies = {
      en: {
        about: {
          title: 'About DINU MARKET Israel',
          html: `
            <p><strong>DINU MARKET</strong> is an online Asian and Indian specialty grocery store operating in <strong>Israel</strong> and delivering exclusively to addresses within Israel.</p>
            <p>We source authentic groceries, sweets, aged basmati rice, spices, sauces, and pantry staples from four kitchens:</p>
            <ul>
              <li><strong>Philippines:</strong> Silver Swan Soy Sauce (1000 ml), sawsawan, pancit noodles, merienda, and classic Pinoy pantry essentials.</li>
              <li><strong>Thailand:</strong> Thai curry pastes, coconut milk, jasmine rice, and authentic Thai condiments.</li>
              <li><strong>India:</strong> Haldiram’s Sweets &amp; Savouries, Lal Qilla Supreme Basmati Rice (5 kg), Flavorz Natural Jaggery.</li>
              <li><strong>Sri Lanka:</strong> Ceylon spices, sambols, roasted curry powders, and coconut staples.</li>
            </ul>
          `
        },
        contact: {
          title: 'Contact DINU MARKET Customer Support (Israel)',
          html: `
            <p>Message us in Tagalog, Thai, Sinhala, Hindi, Hebrew, or English — a real person answers on WhatsApp, phone, or email:</p>
            <ul>
              <li><strong>WhatsApp (Fastest):</strong> <a href="${eWa}" target="_blank" rel="noopener">Chat on WhatsApp (<span dir="ltr">${ePhone}</span>)</a></li>
              <li><strong>Phone (Israel):</strong> <a href="tel:+972548124900" dir="ltr">${ePhone}</a></li>
              <li><strong>Customer Support Email:</strong> <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a></li>
              <li><strong>Operating Hours:</strong> Sunday – Thursday, 08:30 – 18:00 (Israel Time)</li>
              <li><strong>Delivery Coverage:</strong> Order by ${eCutoff} for next-day delivery across Israel (free delivery over <span dir="ltr">₪${eFree}</span>).</li>
            </ul>
          `
        },
        shipping: {
          title: 'Shipping & Delivery Policy (Israel Only)',
          html: `
            <p>Order by <strong>${eCutoff}</strong> for next-business-day dispatch across Israel via <strong>Standard Courier</strong>, <strong>Express Delivery</strong>, and <strong>24/7 Local Pickup Lockers</strong> (free standard delivery over <strong dir="ltr">₪${eFree}</strong>):</p>
            ${shippingRowsHtml('Israeli Delivery Zone', 'Standard Courier', 'Pickup Locker', 'Est. Delivery', '1–3 Business Days')}
          `
        },
        returns: {
          title: 'Returns & Refunds Policy (Israeli Consumer Protection Law)',
          html: `
            <p>In full compliance with the <strong>Israeli Consumer Protection Law, 5741-1981 (חוק הגנת הצרכן)</strong>:</p>
            <ul>
              <li>Any damaged, defective, or incorrect item is eligible for an immediate replacement or full refund in ₪ ILS with an official Israeli Credit Tax Invoice (<em>חשבונית זיכוי</em>).</li>
              <li>Contact <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> or call <a href="tel:+972548124900" dir="ltr">${ePhone}</a> with your Order Number to initiate a return or refund.</li>
            </ul>
          `
        },
        privacy: {
          title: 'Privacy Policy & Cookie Policy',
          html: `
            <p>DINU MARKET Israel Ltd. protects your personal data in accordance with the Israeli Protection of Privacy Law, 5741-1981 (Amendment 13) and GDPR standards:</p>
            <ul>
              <li>We collect only the contact and delivery details required to fulfil your domestic Israeli order and issue statutory tax invoices.</li>
              <li>Newsletter and promotional emails require explicit opt-in consent (unchecked by default).</li>
            </ul>
          `
        },
        terms: {
          title: 'Terms & Conditions of Service',
          html: `
            <p>All prices on DINU MARKET are displayed in Israeli New Shekels (₪ ILS) inclusive of 18% VAT (<em>כולל מע״מ</em>), alongside unit pricing per 100g / 100ml. Delivery is restricted strictly to addresses within Israel.</p>
          `
        }
      },
      he: {
        about: {
          title: 'אודות דינו מרקט ישראל',
          html: `
            <p><strong>דינו מרקט (DINU MARKET)</strong> היא חנות מקוונת למצרכי מזון אותנטיים מאסיה והודו הפועלת ב<strong>ישראל</strong> ומבצעת משלוחים לכתובות בישראל בלבד.</p>
            <p>אנו מייבאים ומספקים מצרכים אותנטיים, ממתקים, אורז בסמטי מיושן, תבלינים, רטבים ומוצרי מזווה מארבעה מטבחים:</p>
            <ul>
              <li><strong>פיליפינים:</strong> רוטב סויה Silver Swan (1000 מ"ל), רטבים, אטריות פנסיט, חטיפים ומוצרי מזווה פיליפיניים קלאסיים.</li>
              <li><strong>תאילנד:</strong> מחיות קארי תאילנדיות, חלב קוקוס, אורז יסמין ורטבים תאילנדיים אותנטיים.</li>
              <li><strong>הודו:</strong> ממתקים וחטיפים של Haldiram’s, אורז בסמטי Lal Qilla (5 ק"ג) וג'אגרי טבעי.</li>
              <li><strong>סרי לנקה:</strong> תבליני ציילון, סמבולים, אבקות קארי קלויות ומוצרי קוקוס.</li>
            </ul>
          `
        },
        contact: {
          title: 'יצירת קשר ושירות לקוחות דינו מרקט (ישראל)',
          html: `
            <p>כתבו לנו בעברית, אנגלית, טאגאלוג, תאית, סינהלית או הינדי — נציג אנושי עונה בוואטסאפ, בטלפון או בדוא"ל:</p>
            <ul>
              <li><strong>וואטסאפ (המהיר ביותר):</strong> <a href="${eWa}" target="_blank" rel="noopener">שיחה בוואטסאפ (<span dir="ltr">${ePhone}</span>)</a></li>
              <li><strong>טלפון (ישראל):</strong> <a href="tel:+972548124900" dir="ltr">${ePhone}</a></li>
              <li><strong>דוא"ל שירות לקוחות:</strong> <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a></li>
              <li><strong>שעות פעילות:</strong> ימים א׳–ה׳, 08:30–18:00 (שעון ישראל)</li>
              <li><strong>אזורי משלוח:</strong> הזמינו עד ${eCutoff} למשלוח ביום העסקים הבא ברחבי ישראל (משלוח חינם מעל <span dir="ltr">₪${eFree}</span>).</li>
            </ul>
          `
        },
        shipping: {
          title: 'מדיניות משלוחים ואספקה (ישראל בלבד)',
          html: `
            <p>הזמינו עד <strong>${eCutoff}</strong> להוצאת משלוח ביום העסקים הבא ברחבי ישראל באמצעות <strong>שליח עד הבית</strong>, <strong>משלוח מהיר</strong> ו<strong>לוקרים לאיסוף עצמי 24/7</strong> (משלוח רגיל חינם מעל <strong dir="ltr">₪${eFree}</strong>):</p>
            ${shippingRowsHtml('אזור חלוקה בישראל', 'שליח רגיל', 'לוקר איסוף', 'זמן אספקה משוער', '1–3 ימי עסקים')}
          `
        },
        returns: {
          title: 'מדיניות החזרות והחזרים כספיים (חוק הגנת הצרכן)',
          html: `
            <p>בהתאם מלא ל<strong>חוק הגנת הצרכן, תשמ"א-1981</strong>:</p>
            <ul>
              <li>כל מוצר פגום, ניזוק או שגוי זכאי להחלפה מיידית או להחזר כספי מלא בש"ח (₪) בצירוף <em>חשבונית זיכוי</em> רשמית.</li>
              <li>צרו קשר בדוא"ל <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> או בטלפון <a href="tel:+972548124900" dir="ltr">${ePhone}</a> עם מספר ההזמנה לפתיחת פניית החזרה או זיכוי.</li>
            </ul>
          `
        },
        privacy: {
          title: 'מדיניות פרטיות ועוגיות',
          html: `
            <p>דינו מרקט ישראל בע"מ מגנה על המידע האישי שלכם בהתאם לחוק הגנת הפרטיות, תשמ"א-1981 (תיקון 13) ותקני GDPR:</p>
            <ul>
              <li>אנו אוספים רק את פרטי הקשר והמשלוח הנדרשים להשלמת ההזמנה שלכם בישראל ולהפקת חשבוניות מס כחוק.</li>
              <li>קבלת ניוזלטרים והודעות מבצעים מחייבת הסכמה מפורשת (לא מסומן כברירת מחדל).</li>
            </ul>
          `
        },
        terms: {
          title: 'תנאי שימוש ורכישה',
          html: `
            <p>כל המחירים בדינו מרקט מוצגים בשקלים חדשים (₪) וכוללים 18% מע״מ, לצד מחיר ליחידת מידה ל-100 גרם / 100 מ"ל. המשלוחים מוגבלים לכתובות בישראל בלבד.</p>
          `
        }
      },
      tl: {
        about: {
          title: 'Tungkol sa DINU MARKET Israel',
          html: `
            <p>Ang <strong>DINU MARKET</strong> ay isang online na tindahan ng produktong Asyano at Indian na nag-ooperate sa <strong>Israel</strong> at naghahatid lamang sa mga address sa loob ng Israel.</p>
            <p>Nag-aalok kami ng tunay na groceries, matamis, basmati rice, pampalasa, sawsawan, at pantry staples mula sa apat na kusina:</p>
            <ul>
              <li><strong>Pilipinas:</strong> Silver Swan Soy Sauce (1000 ml), sawsawan, pancit noodles, merienda, at klasikong sangkap Pinoy.</li>
              <li><strong>Thailand:</strong> Thai curry pastes, coconut milk, jasmine rice, at tunay na Thai condiments.</li>
              <li><strong>India:</strong> Haldiram’s Sweets &amp; Savouries, Lal Qilla Supreme Basmati Rice (5 kg), at Flavorz Natural Jaggery.</li>
              <li><strong>Sri Lanka:</strong> Ceylon spices, sambols, roasted curry powders, at produktong niyog.</li>
            </ul>
          `
        },
        contact: {
          title: 'Makipag-ugnayan sa DINU MARKET Customer Support (Israel)',
          html: `
            <p>Magpadala ng mensahe sa Tagalog, Thai, Sinhala, Hindi, Hebrew, o English — totoong tao ang sasagot sa WhatsApp, telepono, o email:</p>
            <ul>
              <li><strong>WhatsApp (Pinakamabilis):</strong> <a href="${eWa}" target="_blank" rel="noopener">Mag-chat sa WhatsApp (<span dir="ltr">${ePhone}</span>)</a></li>
              <li><strong>Telepono (Israel):</strong> <a href="tel:+972548124900" dir="ltr">${ePhone}</a></li>
              <li><strong>Email ng Suporta:</strong> <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a></li>
              <li><strong>Oras ng Operasyon:</strong> Linggo – Huwebes, 08:30 – 18:00 (Oras ng Israel)</li>
              <li><strong>Saklaw ng Delivery:</strong> Umorder bago ang ${eCutoff} para sa susunod na araw na delivery sa Israel (libreng delivery sa higit <span dir="ltr">₪${eFree}</span>).</li>
            </ul>
          `
        },
        shipping: {
          title: 'Patakaran sa Pagpapadala at Delivery (Israel Lamang)',
          html: `
            <p>Umorder bago ang <strong>${eCutoff}</strong> para sa susunod na araw ng trabaho na delivery sa buong Israel sa pamamagitan ng <strong>Standard Courier</strong>, <strong>Express Delivery</strong>, at <strong>24/7 Pickup Lockers</strong> (libreng standard delivery sa higit <strong dir="ltr">₪${eFree}</strong>):</p>
            ${shippingRowsHtml('Lugar ng Delivery sa Israel', 'Standard Courier', 'Pickup Locker', 'Tinatayang Delivery', '1–3 Araw ng Trabaho')}
          `
        },
        returns: {
          title: 'Patakaran sa Pagbabalik at Refund (Batas ng Israel)',
          html: `
            <p>Alinsunod sa <strong>Israeli Consumer Protection Law, 5741-1981</strong>:</p>
            <ul>
              <li>Ang anumang sirang, depektibo, o maling produkto ay maaaring palitan agad o i-refund nang buo sa ₪ ILS na may opisyal na Credit Tax Invoice.</li>
              <li>Makipag-ugnayan sa <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> o tumawag sa <a href="tel:+972548124900" dir="ltr">${ePhone}</a> kasama ang iyong Order Number.</li>
            </ul>
          `
        },
        privacy: {
          title: 'Patakaran sa Privacy at Cookies',
          html: `
            <p>Pinoprotektahan ng DINU MARKET Israel Ltd. ang iyong personal na impormasyon alinsunod sa Israeli Protection of Privacy Law at mga pamantayan ng GDPR:</p>
            <ul>
              <li>Kinokolekta lamang namin ang mga detalye ng pakikipag-ugnayan at delivery na kailangan upang maipadala ang iyong order at makapag-isyu ng resibo.</li>
              <li>Ang mga promotional email ay nangangailangan ng iyong malinaw na pahintulot.</li>
            </ul>
          `
        },
        terms: {
          title: 'Mga Tuntunin at Kundisyon ng Serbisyo',
          html: `
            <p>Lahat ng presyo sa DINU MARKET ay nasa Israeli New Shekels (₪ ILS) na may kasamang 18% VAT, kasama ang presyo bawat 100g / 100ml. Ang delivery ay para lamang sa mga address sa loob ng Israel.</p>
          `
        }
      },
      th: {
        about: {
          title: 'เกี่ยวกับ DINU MARKET อิสราเอล',
          html: `
            <p><strong>DINU MARKET</strong> เป็นร้านขายของชำเอเชียและอินเดียออนไลน์ที่ดำเนินงานใน<strong>อิสราเอล</strong> และจัดส่งเฉพาะที่อยู่ภายในประเทศอิสราเอลเท่านั้น</p>
            <p>เราคัดสรรสินค้าต้นตำรับ ขนม ข้าวบาสมาติ เครื่องเทศ ซอส และวัตถุดิบจาก 4 ครัว:</p>
            <ul>
              <li><strong>ฟิลิปปินส์:</strong> ซอสถั่วเหลือง Silver Swan (1000 มล.), ซอสจิ้ม, บะหมี่แพนซิต และวัตถุดิบฟิลิปปินส์ต้นตำรับ</li>
              <li><strong>ไทย:</strong> พริกแกงไทย, กะทิ, ข้าวหอมมะลิ และเครื่องปรุงรสไทยแท้</li>
              <li><strong>อินเดีย:</strong> ขนม Haldiram’s, ข้าวบาสมาติ Lal Qilla (5 กก.) และน้ำตาลโตนดธรรมชาติ</li>
              <li><strong>ศรีลังกา:</strong> เครื่องเทศซีลอน, ซัมโบล, ผงกะหรี่คั่ว และผลิตภัณฑ์มะพร้าว</li>
            </ul>
          `
        },
        contact: {
          title: 'ติดต่อฝ่ายบริการลูกค้า DINU MARKET (อิสราเอล)',
          html: `
            <p>ส่งข้อความหาเราได้ทั้งภาษาไทย ตากาล็อก สิงหล ฮินดี ฮีบรู หรืออังกฤษ — มีทีมงานตัวจริงคอยตอบทาง WhatsApp โทรศัพท์ หรืออีเมล:</p>
            <ul>
              <li><strong>WhatsApp (เร็วที่สุด):</strong> <a href="${eWa}" target="_blank" rel="noopener">แชททาง WhatsApp (<span dir="ltr">${ePhone}</span>)</a></li>
              <li><strong>โทรศัพท์ (อิสราเอล):</strong> <a href="tel:+972548124900" dir="ltr">${ePhone}</a></li>
              <li><strong>อีเมลฝ่ายบริการลูกค้า:</strong> <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a></li>
              <li><strong>เวลาทำการ:</strong> วันอาทิตย์ – วันพฤหัสบดี 08:30 – 18:00 (เวลาอิสราเอล)</li>
              <li><strong>พื้นที่จัดส่ง:</strong> สั่งซื้อก่อน ${eCutoff} เพื่อจัดส่งในวันถัดไปทั่วอิสราเอล (ส่งฟรีเมื่อสั่งซื้อเกิน <span dir="ltr">₪${eFree}</span>)</li>
            </ul>
          `
        },
        shipping: {
          title: 'นโยบายการจัดส่งสินค้า (เฉพาะในอิสราเอล)',
          html: `
            <p>สั่งซื้อก่อน <strong>${eCutoff}</strong> เพื่อจัดส่งในวันทำการถัดไปทั่วอิสราเอลผ่าน <strong>ขนส่งมาตรฐาน</strong>, <strong>จัดส่งด่วน</strong> และ <strong>ตู้รับสินค้า 24/7</strong> (ส่งมาตรฐานฟรีเมื่อเกิน <strong dir="ltr">₪${eFree}</strong>):</p>
            ${shippingRowsHtml('พื้นที่จัดส่งในอิสราเอล', 'ขนส่งมาตรฐาน', 'ตู้รับสินค้า', 'ระยะเวลาจัดส่งโดยประมาณ', '1–3 วันทำการ')}
          `
        },
        returns: {
          title: 'นโยบายการคืนสินค้าและการคืนเงิน',
          html: `
            <p>ปฏิบัติตาม<strong>กฎหมายคุ้มครองผู้บริโภคของอิสราเอล (5741-1981)</strong> อย่างครบถ้วน:</p>
            <ul>
              <li>สินค้าที่เสียหาย ชำรุด หรือจัดส่งผิด สามารถเปลี่ยนสินค้าทันทีหรือขอคืนเงินเต็มจำนวนเป็นสกุลเงิน ₪ ILS พร้อมใบลดหนี้อย่างเป็นทางการ</li>
              <li>ติดต่อ <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> หรือโทร <a href="tel:+972548124900" dir="ltr">${ePhone}</a> พร้อมแจ้งหมายเลขคำสั่งซื้อของคุณ</li>
            </ul>
          `
        },
        privacy: {
          title: 'นโยบายความเป็นส่วนตัวและคุกกี้',
          html: `
            <p>DINU MARKET Israel Ltd. ปกป้องข้อมูลส่วนบุคคลของคุณตามกฎหมายคุ้มครองความเป็นส่วนตัวของอิสราเอลและมาตรฐาน GDPR:</p>
            <ul>
              <li>เราเก็บรวบรวมเฉพาะข้อมูลการติดต่อและการจัดส่งที่จำเป็นต่อการดำเนินการคำสั่งซื้อและการออกใบกำกับภาษี</li>
              <li>อีเมลโปรโมชั่นจะส่งเฉพาะเมื่อคุณยินยอมเท่านั้น</li>
            </ul>
          `
        },
        terms: {
          title: 'ข้อกำหนดและเงื่อนไขการให้บริการ',
          html: `
            <p>ราคาทั้งหมดบน DINU MARKET แสดงเป็นเงินเชเกลอิสราเอล (₪ ILS) รวมภาษีมูลค่าเพิ่ม 18% แล้ว พร้อมแสดงราคาต่อ 100 กรัม / 100 มล. จัดส่งเฉพาะที่อยู่ภายในประเทศอิสราเอลเท่านั้น</p>
          `
        }
      },
      hi: {
        about: {
          title: 'DINU MARKET इज़राइल के बारे में',
          html: `
            <p><strong>DINU MARKET</strong> <strong>इज़राइल</strong> में संचालित एक ऑनलाइन एशियाई और भारतीय किराना स्टोर है, जो केवल इज़राइल के भीतर पतों पर डिलीवरी करता है।</p>
            <p>हम चार रसोइयों से प्रामाणिक किराना, मिठाइयाँ, बासमती चावल, मसाले, सॉस और पैंट्री उत्पाद लाते हैं:</p>
            <ul>
              <li><strong>फिलीपींस:</strong> Silver Swan सोया सॉस (1000 ml), सॉस, पैनसिट नूडल्स और क्लासिक पिनॉय उत्पाद।</li>
              <li><strong>थाईलैंड:</strong> थाई करी पेस्ट, नारियल का दूध, जैस्मिन चावल और प्रामाणिक थाई मसाले।</li>
              <li><strong>भारत:</strong> Haldiram’s मिठाइयाँ और नमकीन, Lal Qilla सुप्रीम बासमती चावल (5 किग्रा) और प्राकृतिक गुड़।</li>
              <li><strong>श्रीलंका:</strong> सीलोन मसाले, संबोल, भुना हुआ करी पाउडर और नारियल उत्पाद।</li>
            </ul>
          `
        },
        contact: {
          title: 'DINU MARKET ग्राहक सहायता से संपर्क करें (इज़राइल)',
          html: `
            <p>हमें हिंदी, अंग्रेज़ी, हिब्रू, तागालोग, थाई या सिंहली में संदेश भेजें — हमारे प्रतिनिधि WhatsApp, फ़ोन या ईमेल पर उत्तर देते हैं:</p>
            <ul>
              <li><strong>WhatsApp (सबसे तेज़):</strong> <a href="${eWa}" target="_blank" rel="noopener">WhatsApp पर चैट करें (<span dir="ltr">${ePhone}</span>)</a></li>
              <li><strong>फ़ोन (इज़राइल):</strong> <a href="tel:+972548124900" dir="ltr">${ePhone}</a></li>
              <li><strong>ग्राहक सहायता ईमेल:</strong> <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a></li>
              <li><strong>कार्य समय:</strong> रविवार – गुरुवार, 08:30 – 18:00 (इज़राइल समय)</li>
              <li><strong>डिलीवरी कवरेज:</strong> पूरे इज़राइल में अगले दिन डिलीवरी के लिए ${eCutoff} से पहले ऑर्डर करें (<span dir="ltr">₪${eFree}</span> से ऊपर मुफ़्त डिलीवरी)।</li>
            </ul>
          `
        },
        shipping: {
          title: 'शिपिंग और डिलीवरी नीति (केवल इज़राइल)',
          html: `
            <p>पूरे इज़राइल में अगले कार्य दिवस पर डिलीवरी के लिए <strong>${eCutoff}</strong> से पहले ऑर्डर करें — <strong>स्टैंडर्ड कूरियर</strong>, <strong>एक्सप्रेस डिलीवरी</strong> और <strong>24/7 पिकअप लॉकर</strong> उपलब्ध (<strong dir="ltr">₪${eFree}</strong> से ऊपर मुफ़्त स्टैंडर्ड डिलीवरी):</p>
            ${shippingRowsHtml('इज़राइल डिलीवरी ज़ोन', 'स्टैंडर्ड कूरियर', 'पिकअप लॉकर', 'अनुमानित डिलीवरी', '1–3 कार्य दिवस')}
          `
        },
        returns: {
          title: 'रिटर्न और रिफ़ंड नीति (इज़राइली उपभोक्ता संरक्षण कानून)',
          html: `
            <p><strong>इज़राइली उपभोक्ता संरक्षण कानून, 5741-1981</strong> के पूर्ण अनुपालन में:</p>
            <ul>
              <li>कोई भी क्षतिग्रस्त, दोषपूर्ण या गलत आइटम तत्काल प्रतिस्थापन या आधिकारिक क्रेडिट टैक्स इनवॉइस के साथ ₪ ILS में पूर्ण रिफ़ंड के लिए पात्र है।</li>
              <li>रिटर्न या रिफ़ंड के लिए अपने ऑर्डर नंबर के साथ <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> पर ईमेल करें या <a href="tel:+972548124900" dir="ltr">${ePhone}</a> पर कॉल करें।</li>
            </ul>
          `
        },
        privacy: {
          title: 'गोपनीयता और कुकी नीति',
          html: `
            <p>DINU MARKET Israel Ltd. इज़राइली गोपनीयता संरक्षण कानून और GDPR मानकों के अनुसार आपके व्यक्तिगत डेटा की सुरक्षा करता है:</p>
            <ul>
              <li>हम केवल वही संपर्क और डिलीवरी विवरण एकत्र करते हैं जो आपके ऑर्डर को पूरा करने और टैक्स इनवॉइस जारी करने के लिए आवश्यक हैं।</li>
              <li>प्रचार ईमेल के लिए आपकी स्पष्ट सहमति आवश्यक है।</li>
            </ul>
          `
        },
        terms: {
          title: 'सेवा की शर्तें और नियम',
          html: `
            <p>DINU MARKET पर सभी कीमतें 18% VAT सहित इज़राइली न्यू शेकेल (₪ ILS) में प्रदर्शित की जाती हैं। डिलीवरी केवल इज़राइल के पतों तक सीमित है।</p>
          `
        }
      },
      si: {
        about: {
          title: 'DINU MARKET ඊශ්‍රායලය පිළිබඳව',
          html: `
            <p><strong>DINU MARKET</strong> යනු <strong>ඊශ්‍රායලය</strong> තුළ ක්‍රියාත්මක වන අන්තර්ජාල ආසියානු සහ ඉන්දියානු ආහාර ද්‍රව්‍ය වෙළඳසැලක් වන අතර ඊශ්‍රායලය තුළ ලිපිනයන්ට පමණක් බෙදාහරිනු ලැබේ.</p>
            <p>අපි මුළුතැන්ගෙවල් හතරකින් නියම ආහාර ද්‍රව්‍ය, රසකැවිලි, බාස්මතී සහල්, කුළුබඩු සහ සෝස් වර්ග සපයන්නෙමු:</p>
            <ul>
              <li><strong>පිලිපීනය:</strong> Silver Swan සෝයා සෝස් (1000 ml), සෝස් වර්ග, පැන්සිට් නූඩ්ල්ස් සහ පිලිපීන ආහාර ද්‍රව්‍ය.</li>
              <li><strong>තායිලන්තය:</strong> තායි කරි පේස්ට්, පොල් කිරි, ජැස්මින් සහල් සහ තායි කුළුබඩු.</li>
              <li><strong>ඉන්දියාව:</strong> Haldiram’s රසකැවිලි, Lal Qilla බාස්මතී සහල් (5 kg) සහ ස්වභාවික හකුරු.</li>
              <li><strong>ශ්‍රී ලංකාව:</strong> සිලෝන් කුළුබඩු, සම්බෝල, බැදපු තුනපහ සහ පොල් නිෂ්පාදන.</li>
            </ul>
          `
        },
        contact: {
          title: 'DINU MARKET පාරිභෝගික සේවාව අමතන්න (ඊශ්‍රායලය)',
          html: `
            <p>සිංහල, ඉංග්‍රීසි, හීබෘ, හින්දි, තායි හෝ ටගාලොග් භාෂාවෙන් අපට පණිවිඩයක් එවන්න — WhatsApp, දුරකථන හෝ විද්‍යුත් තැපෑලෙන් අපි පිළිතුරු දෙන්නෙමු:</p>
            <ul>
              <li><strong>WhatsApp (වේගවත්ම):</strong> <a href="${eWa}" target="_blank" rel="noopener">WhatsApp හරහා කතා කරන්න (<span dir="ltr">${ePhone}</span>)</a></li>
              <li><strong>දුරකථන (ඊශ්‍රායලය):</strong> <a href="tel:+972548124900" dir="ltr">${ePhone}</a></li>
              <li><strong>පාරිභෝගික සේවා විද්‍යුත් තැපෑල:</strong> <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a></li>
              <li><strong>වැඩ කරන වේලාවන්:</strong> ඉරිදා – බ්‍රහස්පතින්දා, 08:30 – 18:00 (ඊශ්‍රායල් වේලාව)</li>
              <li><strong>බෙදාහැරීම:</strong> ඊළඟ දින බෙදාහැරීම සඳහා ${eCutoff} ට පෙර ඇණවුම් කරන්න (<span dir="ltr">₪${eFree}</span> ට වැඩි ඇණවුම් සඳහා නොමිලේ).</li>
            </ul>
          `
        },
        shipping: {
          title: 'බෙදාහැරීමේ ප්‍රතිපත්තිය (ඊශ්‍රායලය පමණි)',
          html: `
            <p>ඊශ්‍රායලය පුරා ඊළඟ වැඩකරන දින බෙදාහැරීම සඳහා <strong>${eCutoff}</strong> ට පෙර ඇණවුම් කරන්න (<strong dir="ltr">₪${eFree}</strong> ට වැඩි ඇණවුම් සඳහා සාමාන්‍ය බෙදාහැරීම නොමිලේ):</p>
            ${shippingRowsHtml('ඊශ්‍රායල බෙදාහැරීමේ කලාපය', 'සාමාන්‍ය කුරියර්', 'පිකප් ලොකර්', 'ඇස්තමේන්තුගත කාලය', 'වැඩකරන දින 1–3')}
          `
        },
        returns: {
          title: 'ආපසු භාරදීමේ සහ මුදල් ආපසු ගෙවීමේ ප්‍රතිපත්තිය',
          html: `
            <p><strong>ඊශ්‍රායල පාරිභෝගික ආරක්ෂණ පනත (5741-1981)</strong> ට අනුකූලව:</p>
            <ul>
              <li>හානියට පත්, දෝෂ සහිත හෝ වැරදි අයිතමයක් සඳහා ක්ෂණික ප්‍රතිස්ථාපනයක් හෝ ₪ ILS වලින් සම්පූර්ණ මුදල් ආපසු ගෙවීමක් ලබා ගත හැකිය.</li>
              <li>ඔබේ ඇණවුම් අංකය සමඟ <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> වෙත විද්‍යුත් තැපෑලක් එවන්න හෝ <a href="tel:+972548124900" dir="ltr">${ePhone}</a> අමතන්න.</li>
            </ul>
          `
        },
        privacy: {
          title: 'පෞද්ගලිකත්ව සහ කුකී ප්‍රතිපත්තිය',
          html: `
            <p>DINU MARKET Israel Ltd. ඊශ්‍රායල පෞද්ගලිකත්ව ආරක්ෂණ නීතිය සහ GDPR ප්‍රමිතීන්ට අනුකූලව ඔබේ පුද්ගලික දත්ත ආරක්ෂා කරයි:</p>
            <ul>
              <li>ඔබේ ඇණවුම සම්පූර්ණ කිරීමට සහ බදු ඉන්වොයිසි නිකුත් කිරීමට අවශ්‍ය තොරතුරු පමණක් අපි රැස් කරන්නෙමු.</li>
              <li>ප්‍රවර්ධන ඊමේල් සඳහා ඔබේ පැහැදිලි අවසරය අවශ්‍ය වේ.</li>
            </ul>
          `
        },
        terms: {
          title: 'සේවා නියමයන් සහ කොන්දේසි',
          html: `
            <p>DINU MARKET හි සියලුම මිල ගණන් 18% VAT ඇතුළුව ඊශ්‍රායල නව ශෙකෙල් (₪ ILS) වලින් දක්වා ඇත. බෙදාහැරීම ඊශ්‍රායලය තුළ ලිපිනයන්ට පමණක් සීමා වේ.</p>
          `
        }
      }
    };

    const langPolicies = localizedPolicies[lang] || localizedPolicies.en;
    const extraEn = {
      faq: {
        title: 'Frequently Asked Questions (FAQ)',
        html: `
          <p><strong>1. Where does DINU MARKET deliver?</strong><br/>We deliver exclusively to residential and business addresses within <strong>Israel</strong>. Order by ${eCutoff} for next-day delivery in central Israel.</p>
          <p><strong>2. What currency are prices listed in?</strong><br/>All prices are listed in <strong>Israeli New Shekels (₪ / ILS)</strong> inclusive of 18% Israeli VAT.</p>
          <p><strong>3. Can I order directly on WhatsApp or check out as a guest?</strong><br/>Yes — you can check out online as a Guest, sign into your Customer Account, or <a href="${eWa}" target="_blank" rel="noopener">message us your list on WhatsApp</a>.</p>
          <p><strong>4. Which kitchens do your products come from?</strong><br/>Our products are sourced directly from <strong>the Philippines</strong>, <strong>Thailand</strong>, <strong>India</strong>, and <strong>Sri Lanka</strong>.</p>
        `
      },
      accessibility: {
        title: 'Accessibility Statement (הצהרת נגישות - IS 5568 & WCAG 2.2 AA)',
        html: `
          <p>DINU MARKET conforms to <strong>Israeli Standard IS 5568</strong> and <strong>WCAG 2.2 Level AA</strong>:</p>
          <ul>
            <li>Full keyboard navigation (<code>Tab</code>, <code>Enter</code>, <code>Escape</code>) and visible focus outlines (<code>2px solid #0F4D2C</code>).</li>
            <li>WCAG 2.2 AA contrast ratios across all brand palette tokens, 44×44px minimum touch targets, and semantic ARIA labels.</li>
            <li>For accessibility assistance, contact <a href="mailto:${eEmail}" dir="ltr">${eEmail}</a> or <a href="tel:+972548124900" dir="ltr">${ePhone}</a>.</li>
          </ul>
        `
      },
      security: {
        title: 'Cybersecurity, Supabase RLS & PCI-DSS Architecture',
        html: `
          <ul>
            <li><strong>Centralised Supabase PostgreSQL Database:</strong> Row-Level Security (RLS) policies enforce customer data isolation and role-based admin privileges.</li>
            <li><strong>Atomic Inventory Reservation:</strong> PostgreSQL row-level locks prevent overselling during concurrent checkouts.</li>
            <li><strong>Payment Security:</strong> Tokenized PCI-DSS compliant payment processing with zero storage of raw card numbers or CVV codes.</li>
          </ul>
        `
      }
    };

    const docxPrivacy =
      type === 'privacy' && window.DINU_PRIVACY_POLICIES && window.DINU_PRIVACY_POLICIES[lang]
        ? window.DINU_PRIVACY_POLICIES[lang]
        : null;
    const docxTerms =
      type === 'terms' && window.DINU_TERMS_POLICIES && window.DINU_TERMS_POLICIES[lang]
        ? window.DINU_TERMS_POLICIES[lang]
        : null;
    const p = docxPrivacy || docxTerms || langPolicies[type] || localizedPolicies.en[type] || extraEn[type] || langPolicies.about;
    const closeText = closeLabels[lang] || closeLabels.en;
    content.innerHTML = `
      <div dir="${isRtl ? 'rtl' : 'ltr'}" style="text-align:${isRtl ? 'right' : 'left'};">
        <button type="button" class="modal-close-btn" onclick="app.closeGenericModal()">✕</button>
        <h3 style="margin-top:0;padding-inline-end:32px;">${escapeHtml(p.title)}</h3>
        <div style="font-size:0.9rem;line-height:1.6;max-height:68vh;overflow-y:auto;padding-inline-end:6px;">${p.html}</div>
        <div class="modal-actions-end" style="margin-top:18px;">
          <button type="button" class="btn-primary" onclick="app.closeGenericModal()">${escapeHtml(closeText)}</button>
        </div>
      </div>
    `;
    bd.style.display = 'flex';
  },

  async requestPasswordResetCode(e) {
    e.preventDefault();
    try {
      const email = document.getElementById('resetEmailInput').value;
      const res = await apiFetch('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email })
      });
      const box = document.getElementById('resetStep2Container');
      if (box) box.style.display = 'block';
      const codeInput = document.getElementById('resetCodeInput');
      if (codeInput && res.demo_reset_code) codeInput.value = res.demo_reset_code;
      showToast(res.message);
    } catch (err) {
      showToast(err.message);
    }
  },

  async confirmPasswordReset(e) {
    e.preventDefault();
    try {
      const email = document.getElementById('resetEmailInput').value;
      const reset_code = document.getElementById('resetCodeInput').value;
      const new_password = document.getElementById('resetNewPassInput').value;
      const res = await apiFetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ email, reset_code, new_password })
      });
      showToast(res.message);
      this.openAuthModal('login');
    } catch (err) {
      showToast(err.message);
    }
  },

  async reorderPastOrder(orderNumber) {
    try {
      const res = await apiFetch(`/api/orders/${encodeURIComponent(orderNumber)}/reorder`, {
        method: 'POST'
      });
      state.cart = res.cart;
      this.updateHeaderState();
      this.renderCartDrawer();
      this.toggleCartDrawer(true);
      showToast(res.message);
    } catch (err) {
      showToast(err.message);
    }
  }
};

window.addEventListener('DOMContentLoaded', () => {
  app.init();
});

