/**
 * DINU MARKET — Admin Customer Account Management UI Module
 *
 * Renders the "Customer Account Management" section inside the Admin Dashboard:
 *  - 8 live dynamic KPI summary cards from Supabase
 *  - 8 sticky management action buttons (Add, Edit, Search, Suspend, Reactivate, Remove, Export, Refresh)
 *  - Dynamic auto-suggest search dropdown + status / date range / order filters + Clear Filters
 *  - 12-column scrollable customer table (10 visible rows, sticky column headers)
 *  - Add / Edit Customer details panel (all 5 subsections + unsaved-change warning + duplicate email handling)
 *  - Suspend / Reactivate / Remove (soft-deactivate) confirmation modals with mandatory reason
 *  - Send Password Reset Email confirmation modal
 *  - Customer Order History modal with full order drill-down
 *  - Full 6-language support (en, he, tl, th, hi, si) with RTL layout support
 */

(function () {
  const CUST_I18N = {
    en: {
      section_title: 'Customer Account Management',
      section_subtitle: 'Manage registered customer accounts, statuses, orders, and password recovery via Supabase',
      kpi_total: 'Total Registered',
      kpi_active: 'Active',
      kpi_suspended: 'Suspended',
      kpi_deactivated: 'Deactivated',
      kpi_pending: 'Pending Verification',
      kpi_new_month: 'New This Month',
      kpi_with_orders: 'With Orders',
      kpi_without_orders: 'Without Orders',
      btn_add: 'Add a new customer',
      btn_edit: 'Edit a customer',
      btn_search: 'Search a customer',
      btn_suspend: 'Suspend a customer',
      btn_reactivate: 'Reactivate a customer',
      btn_remove: 'Remove a customer',
      btn_export_csv: 'Export CSV',
      btn_export_xls: 'Export Excel',
      btn_refresh: 'Refresh',
      search_placeholder: 'Search by Customer ID, first/last name, email, or telephone...',
      filter_status: 'Account Status',
      filter_all: 'All Statuses',
      filter_reg_from: 'Registered From',
      filter_reg_to: 'Registered To',
      filter_login_from: 'Last Login From',
      filter_login_to: 'Last Login To',
      filter_orders: 'Order Activity',
      filter_orders_all: 'All Customers',
      filter_orders_with: 'Customers with orders',
      filter_orders_without: 'Customers without orders',
      clear_filters: 'Clear Filters',
      col_select: 'Select',
      col_id: 'Customer ID',
      col_first_name: 'First Name',
      col_last_name: 'Last Name',
      col_email: 'Email Address',
      col_phone: 'Telephone',
      col_reg_date: 'Registration Date',
      col_last_login: 'Last Login',
      col_total_orders: 'Total Orders',
      col_total_spent: 'Total Spent (₪)',
      col_status: 'Account Status',
      col_actions: 'Actions',
      act_view_orders: 'View Orders',
      act_reset_pw: 'Reset Password',
      no_customers: 'No customer accounts match the current filters.',
      panel_add_title: 'Add New Customer Account',
      panel_edit_title: 'Edit Customer Account Details',
      sec_personal: 'Personal Information',
      sec_address: 'Delivery Address',
      sec_account: 'Account Information',
      sec_purchase: 'Purchase Information',
      sec_admin: 'Administrative Information',
      f_customer_id: 'Customer ID (Read-Only)',
      f_first_name: 'First Name *',
      f_last_name: 'Last Name *',
      f_email: 'Email Address *',
      f_phone: 'Telephone *',
      f_language: 'Preferred Language',
      f_street: 'Street Name',
      f_house: 'House Number',
      f_apt: 'Apartment Number',
      f_floor: 'Floor',
      f_city: 'City',
      f_postal: 'Postal Code',
      f_country: 'Country',
      f_delivery_notes: 'Delivery Instructions',
      f_reg_date: 'Registration Date',
      f_last_login: 'Last Login',
      f_email_verified: 'Email Verified',
      f_account_status: 'Account Status',
      f_marketing: 'Marketing Communications Consent',
      f_last_modified: 'Last Account Modification',
      f_deactivated_at: 'Date of Deactivation',
      f_total_orders: 'Total Orders',
      f_completed_orders: 'Completed Purchases',
      f_total_spent: 'Total Spent (₪)',
      f_recent_order: 'Most Recent Order',
      f_admin_notes: 'Internal Administrative Notes',
      f_status_reason: 'Reason for Suspension / Deactivation',
      f_modified_by: 'Last Modified By',
      btn_cancel: 'Cancel',
      btn_save: 'Save',
      saving: 'Saving...',
      unsaved_confirm: 'You have unsaved changes. Are you sure you want to close without saving?',
      status_active: 'Active',
      status_pending_verification: 'Pending Verification',
      status_suspended: 'Suspended',
      status_deactivated: 'Deactivated',
      modal_suspend_title: 'Suspend Customer Account',
      modal_suspend_desc: 'Suspending this account will immediately prevent sign-in and checkout while preserving all historical orders.',
      modal_remove_title: 'Permanently Delete Customer Account',
      modal_remove_desc: 'Are you sure you want to permanently delete this customer account? This action cannot be undone.',
      modal_remove_confirm_btn: 'Permanently Delete Customer',
      modal_remove_deleting: 'Deleting...',
      msg_deleted_success: 'Customer account has been permanently deleted successfully.',
      modal_reactivate_title: 'Reactivate Customer Account',
      modal_reactivate_desc: 'Reactivating this account will restore customer sign-in and ordering access.',
      modal_reason_label: 'Reason (Required) *',
      modal_reason_ph: 'Enter reason for audit log...',
      modal_reset_title: 'Send Password Reset Email',
      modal_reset_desc: 'Send a secure Supabase Authentication password recovery link to this customer? Administrators never have access to customer passwords.',
      orders_modal_title: 'Customer Order History',
      ord_col_num: 'Order #',
      ord_col_date: 'Order Date',
      ord_col_value: 'Value (₪)',
      ord_col_pay: 'Payment Status',
      ord_col_status: 'Order Status',
      ord_col_delivery: 'Delivery Status',
      ord_col_method: 'Delivery Method',
      ord_no_orders: 'This customer has not placed any orders yet.',
      ord_view_details: 'Details',
      dup_email_prompt: 'Customer email address already registered. Would you like to open the existing customer account for editing?',
      confirm_btn: 'Confirm',
      close_btn: 'Close',
      yes_btn: 'Yes',
      no_btn: 'No',
      never: 'Never'
    },
    he: {
      section_title: 'ניהול חשבונות לקוחות',
      section_subtitle: 'צפייה, חיפוש, עריכה וניהול של חשבונות לקוחות, סטטוסים והזמנות מול Supabase',
      kpi_total: 'סה״כ לקוחות',
      kpi_active: 'פעילים',
      kpi_suspended: 'מושעים',
      kpi_deactivated: 'מושבתים',
      kpi_pending: 'ממתינים לאימות',
      kpi_new_month: 'חדשים החודש',
      kpi_with_orders: 'עם הזמנות',
      kpi_without_orders: 'ללא הזמנות',
      btn_add: 'הוספת לקוח חדש',
      btn_edit: 'עריכת לקוח',
      btn_search: 'חיפוש לקוח',
      btn_suspend: 'השעיית לקוח',
      btn_reactivate: 'הפעלת לקוח מחדש',
      btn_remove: 'הסרת לקוח',
      btn_export_csv: 'ייצוא CSV',
      btn_export_xls: 'ייצוא Excel',
      btn_refresh: 'רענון',
      search_placeholder: 'חיפוש לפי מזהה לקוח, שם פרטי/משפחה, אימייל או טלפון...',
      filter_status: 'סטטוס חשבון',
      filter_all: 'כל הסטטוסים',
      filter_reg_from: 'נרשם מתאריך',
      filter_reg_to: 'נרשם עד תאריך',
      filter_login_from: 'התחברות מתאריך',
      filter_login_to: 'התחברות עד תאריך',
      filter_orders: 'פעילות הזמנות',
      filter_orders_all: 'כל הלקוחות',
      filter_orders_with: 'לקוחות עם הזמנות',
      filter_orders_without: 'לקוחות ללא הזמנות',
      clear_filters: 'ניקוי מסננים',
      col_select: 'בחירה',
      col_id: 'מזהה לקוח',
      col_first_name: 'שם פרטי',
      col_last_name: 'שם משפחה',
      col_email: 'כתובת אימייל',
      col_phone: 'טלפון',
      col_reg_date: 'תאריך הרשמה',
      col_last_login: 'התחברות אחרונה',
      col_total_orders: 'סה״כ הזמנות',
      col_total_spent: 'סה״כ רכישות (₪)',
      col_status: 'סטטוס חשבון',
      col_actions: 'פעולות',
      act_view_orders: 'צפייה בהזמנות',
      act_reset_pw: 'איפוס סיסמה',
      no_customers: 'לא נמצאו חשבונות לקוחות התואמים למסננים.',
      panel_add_title: 'הוספת חשבון לקוח חדש',
      panel_edit_title: 'עריכת פרטי חשבון לקוח',
      sec_personal: 'פרטים אישיים',
      sec_address: 'כתובת למשלוח',
      sec_account: 'פרטי חשבון',
      sec_purchase: 'נתוני רכישות',
      sec_admin: 'מידע מנהלי פנימי',
      f_customer_id: 'מזהה לקוח (לקריאה בלבד)',
      f_first_name: 'שם פרטי *',
      f_last_name: 'שם משפחה *',
      f_email: 'כתובת אימייל *',
      f_phone: 'טלפון *',
      f_language: 'שפה מועדפת',
      f_street: 'רחוב',
      f_house: 'מספר בית',
      f_apt: 'מספר דירה',
      f_floor: 'קומה',
      f_city: 'עיר',
      f_postal: 'מיקוד',
      f_country: 'מדינה',
      f_delivery_notes: 'הוראות למשלוח',
      f_reg_date: 'תאריך הרשמה',
      f_last_login: 'התחברות אחרונה',
      f_email_verified: 'אימייל מאומת',
      f_account_status: 'סטטוס חשבון',
      f_marketing: 'אישור קבלת דיוור שיווקי',
      f_last_modified: 'עדכון אחרון',
      f_deactivated_at: 'תאריך השבתה',
      f_total_orders: 'סה״כ הזמנות',
      f_completed_orders: 'רכישות שהושלמו',
      f_total_spent: 'סה״כ הוצאה (₪)',
      f_recent_order: 'הזמנה אחרונה',
      f_admin_notes: 'הערות מנהל פנימיות',
      f_status_reason: 'סיבת השעיה / השבתה',
      f_modified_by: 'עודכן לאחרונה ע״י',
      btn_cancel: 'ביטול',
      btn_save: 'שמירה',
      saving: 'שומר...',
      unsaved_confirm: 'ישנם שינויים שלא נשמרו. האם לסגור ללא שמירה?',
      status_active: 'פעיל',
      status_pending_verification: 'ממתין לאימות',
      status_suspended: 'מושעה',
      status_deactivated: 'מושבת',
      modal_suspend_title: 'השעיית חשבון לקוח',
      modal_suspend_desc: 'השעיית החשבון תחסום התחברות ורכישות באופן מיידי תוך שמירה על היסטוריית ההזמנות.',
      modal_remove_title: 'מחיקה לצמיתות של חשבון לקוח',
      modal_remove_desc: 'האם אתם בטוחים שברצונכם למחוק חשבון לקוח זה לצמיתות? פעולה זו אינה ניתנת לביטול.',
      modal_remove_confirm_btn: 'מחיקת לקוח לצמיתות',
      modal_remove_deleting: 'מוחק...',
      msg_deleted_success: 'חשבון הלקוח נמחק לצמיתות בהצלחה.',
      modal_reactivate_title: 'הפעלת חשבון לקוח מחדש',
      modal_reactivate_desc: 'הפעלה מחדש תחזיר ללקוח גישה להתחברות וביצוע הזמנות.',
      modal_reason_label: 'סיבה (חובה) *',
      modal_reason_ph: 'הזינו סיבה לתיעוד ביומן הביקורת...',
      modal_reset_title: 'שליחת מייל לאיפוס סיסמה',
      modal_reset_desc: 'לשלוח קישור מאובטח לאיפוס סיסמה לכתובת האימייל של הלקוח?',
      orders_modal_title: 'היסטוריית הזמנות לקוח',
      ord_col_num: 'מס׳ הזמנה',
      ord_col_date: 'תאריך',
      ord_col_value: 'סכום (₪)',
      ord_col_pay: 'סטטוס תשלום',
      ord_col_status: 'סטטוס הזמנה',
      ord_col_delivery: 'סטטוס משלוח',
      ord_col_method: 'שיטת משלוח',
      ord_no_orders: 'לקוח זה עדיין לא ביצע הזמנות.',
      ord_view_details: 'פרטים',
      dup_email_prompt: 'כתובת האימייל כבר רשומה במערכת. האם לפתוח את חשבון הלקוח הקיים לעריכה?',
      confirm_btn: 'אישור',
      close_btn: 'סגירה',
      yes_btn: 'כן',
      no_btn: 'לא',
      never: 'אף פעם'
    },
    tl: {
      section_title: 'Pamamahala ng Customer Account',
      section_subtitle: 'Pamahalaan ang mga rehistradong customer account, status, order, at password reset sa Supabase',
      kpi_total: 'Kabuuang Rehistrado',
      kpi_active: 'Aktibo',
      kpi_suspended: 'Suspendido',
      kpi_deactivated: 'Na-deactivate',
      kpi_pending: 'Naghihintay ng Beripikasyon',
      kpi_new_month: 'Bago Ngayong Buwan',
      kpi_with_orders: 'May Order',
      kpi_without_orders: 'Walang Order',
      btn_add: 'Magdagdag ng customer',
      btn_edit: 'I-edit ang customer',
      btn_search: 'Maghanap ng customer',
      btn_suspend: 'I-suspend ang customer',
      btn_reactivate: 'I-reactivate ang customer',
      btn_remove: 'Alisin ang customer',
      btn_export_csv: 'I-export CSV',
      btn_export_xls: 'I-export Excel',
      btn_refresh: 'I-refresh',
      clear_filters: 'I-clear ang Filter',
      act_view_orders: 'Tingnan ang Order',
      act_reset_pw: 'I-reset ang Password',
      btn_cancel: 'Kanselahin',
      btn_save: 'I-save',
      status_active: 'Aktibo',
      status_pending_verification: 'Naghihintay ng Beripikasyon',
      status_suspended: 'Suspendido',
      status_deactivated: 'Na-deactivate',
      modal_remove_title: 'Permanenteng Tanggalin ang Customer Account',
      modal_remove_desc: 'Sigurado ka bang gusto mong permanenteng tanggalin ang customer account na ito? Hindi na ito maibabalik.',
      modal_remove_confirm_btn: 'Permanenteng Tanggalin ang Customer',
      msg_deleted_success: 'Matagumpay na permanenteng natanggal ang customer account.'
    },
    th: {
      section_title: 'การจัดการบัญชีลูกค้า',
      section_subtitle: 'จัดการบัญชีลูกค้า สถานะ คำสั่งซื้อ และการรีเซ็ตรหัสผ่านผ่าน Supabase',
      kpi_total: 'ลูกค้าทั้งหมด',
      kpi_active: 'ใช้งานอยู่',
      kpi_suspended: 'ถูกระงับ',
      kpi_deactivated: 'ปิดใช้งานแล้ว',
      kpi_pending: 'รอการยืนยัน',
      kpi_new_month: 'ใหม่เดือนนี้',
      kpi_with_orders: 'มีคำสั่งซื้อ',
      kpi_without_orders: 'ยังไม่มีคำสั่งซื้อ',
      btn_add: 'เพิ่มลูกค้าใหม่',
      btn_edit: 'แก้ไขลูกค้า',
      btn_search: 'ค้นหาลูกค้า',
      btn_suspend: 'ระงับบัญชีลูกค้า',
      btn_reactivate: 'เปิดใช้งานอีกครั้ง',
      btn_remove: 'ลบบัญชีลูกค้า',
      btn_export_csv: 'ส่งออก CSV',
      btn_export_xls: 'ส่งออก Excel',
      btn_refresh: 'รีเฟรช',
      clear_filters: 'ล้างตัวกรอง',
      act_view_orders: 'ดูคำสั่งซื้อ',
      act_reset_pw: 'รีเซ็ตรหัสผ่าน',
      btn_cancel: 'ยกเลิก',
      btn_save: 'บันทึก',
      status_active: 'ใช้งานอยู่',
      status_pending_verification: 'รอการยืนยัน',
      status_suspended: 'ถูกระงับ',
      status_deactivated: 'ปิดใช้งานแล้ว',
      modal_remove_title: 'ลบบัญชีลูกค้าถาวร',
      modal_remove_desc: 'คุณแน่ใจหรือไม่ว่าต้องการลบบัญชีลูกค้านี้อย่างถาวร? การดำเนินการนี้ไม่สามารถย้อนกลับได้',
      modal_remove_confirm_btn: 'ลบบัญชีลูกค้าถาวร',
      msg_deleted_success: 'ลบบัญชีลูกค้าอย่างถาวรเรียบร้อยแล้ว'
    },
    hi: {
      section_title: 'ग्राहक खाता प्रबंधन',
      section_subtitle: 'Supabase के माध्यम से पंजीकृत ग्राहक खातों, स्थिति, ऑर्डर और पासवर्ड रीसेट का प्रबंधन करें',
      kpi_total: 'कुल पंजीकृत',
      kpi_active: 'सक्रिय',
      kpi_suspended: 'निलंबित',
      kpi_deactivated: 'निष्क्रिय',
      kpi_pending: 'सत्यापन लंबित',
      kpi_new_month: 'इस माह नए',
      kpi_with_orders: 'ऑर्डर सहित',
      kpi_without_orders: 'बिना ऑर्डर',
      btn_add: 'नया ग्राहक जोड़ें',
      btn_edit: 'ग्राहक संपादित करें',
      btn_search: 'ग्राहक खोजें',
      btn_suspend: 'ग्राहक निलंबित करें',
      btn_reactivate: 'पुनः सक्रिय करें',
      btn_remove: 'ग्राहक हटाएं',
      btn_export_csv: 'CSV निर्यात',
      btn_export_xls: 'Excel निर्यात',
      btn_refresh: 'रीफ़्रेश',
      clear_filters: 'फ़िल्टर साफ़ करें',
      act_view_orders: 'ऑर्डर देखें',
      act_reset_pw: 'पासवर्ड रीसेट',
      btn_cancel: 'रद्द करें',
      btn_save: 'सहेजें',
      status_active: 'सक्रिय',
      status_pending_verification: 'सत्यापन लंबित',
      status_suspended: 'निलंबित',
      status_deactivated: 'निष्क्रिय',
      modal_remove_title: 'ग्राहक खाता स्थायी रूप से हटाएं',
      modal_remove_desc: 'क्या आप वाकई इस ग्राहक खाते को स्थायी रूप से हटाना चाहते हैं? यह क्रिया पूर्ववत नहीं की जा सकती।',
      modal_remove_confirm_btn: 'ग्राहक को स्थायी रूप से हटाएं',
      msg_deleted_success: 'ग्राहक खाता सफलतापूर्वक स्थायी रूप से हटा दिया गया है।'
    },
    si: {
      section_title: 'පාරිභෝගික ගිණුම් කළමනාකරණය',
      section_subtitle: 'Supabase හරහා ලියාපදිංචි පාරිභෝගික ගිණුම්, තත්ත්වයන් සහ ඇණවුම් කළමනාකරණය කරන්න',
      kpi_total: 'මුළු ලියාපදිංචි',
      kpi_active: 'සක්‍රීය',
      kpi_suspended: 'අත්හිටුවූ',
      kpi_deactivated: 'අක්‍රීය කළ',
      kpi_pending: 'තහවුරු කිරීමට ඇති',
      kpi_new_month: 'මෙම මාසයේ නව',
      kpi_with_orders: 'ඇණවුම් ඇති',
      kpi_without_orders: 'ඇණවුම් නැති',
      btn_add: 'නව පාරිභෝගිකයෙකු එක් කරන්න',
      btn_edit: 'පාරිභෝගිකයා සංස්කරණය',
      btn_search: 'පාරිභෝගිකයෙකු සොයන්න',
      btn_suspend: 'අත්හිටුවන්න',
      btn_reactivate: 'නැවත සක්‍රීය කරන්න',
      btn_remove: 'ඉවත් කරන්න',
      btn_export_csv: 'CSV අපනයනය',
      btn_export_xls: 'Excel අපනයනය',
      btn_refresh: 'නැවුම් කරන්න',
      clear_filters: 'පෙරහන් ඉවත් කරන්න',
      act_view_orders: 'ඇණවුම් බලන්න',
      act_reset_pw: 'මුරපදය යළි පිහිටුවන්න',
      btn_cancel: 'අවලංගු කරන්න',
      btn_save: 'සුරකින්න',
      status_active: 'සක්‍රීය',
      status_pending_verification: 'තහවුරු කිරීමට ඇති',
      status_suspended: 'අත්හිටුවූ',
      status_deactivated: 'අක්‍රීය කළ',
      modal_remove_title: 'පාරිභෝගික ගිණුම ස්ථිරවම මකන්න',
      modal_remove_desc: 'ඔබට මෙම පාරිභෝගික ගිණුම ස්ථිරවම මැකීමට අවශ්‍ය බව විශ්වාසද? මෙම ක්‍රියාව ආපසු හැරවිය නොහැක.',
      modal_remove_confirm_btn: 'පාරිභෝගිකයා ස්ථිරවම මකන්න',
      msg_deleted_success: 'පාරිභෝගික ගිණුම සාර්ථකව ස්ථිරවම මකා දමන ලදී.'
    }
  };

  function cmT(key) {
    const lang = (window.state && window.state.lang) || 'en';
    const dict = CUST_I18N[lang] || CUST_I18N.en;
    return dict[key] || CUST_I18N.en[key] || key;
  }

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString();
  }

  function fmtDateTime(iso) {
    if (!iso) return cmT('never');
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
  }

  function statusBadgeStyle(status) {
    const s = String(status || 'active').toLowerCase();
    if (s === 'active') return 'background:#DCFCE7;color:#166534;border:1px solid #22C55E;';
    if (s === 'suspended') return 'background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;';
    if (s === 'deactivated') return 'background:#FEE2E2;color:#991B1B;border:1px solid #EF4444;';
    return 'background:#E0F2FE;color:#075985;border:1px solid #38BDF8;';
  }

  const cmState = {
    loaded: false,
    loading: false,
    customers: [],
    stats: {
      total_registered: 0,
      active: 0,
      suspended: 0,
      deactivated: 0,
      pending_verification: 0,
      new_this_month: 0,
      with_orders: 0,
      without_orders: 0
    },
    permissions: { can_write: true, can_export: true },
    selectedId: null,
    searchOpen: false,
    dropdownOpen: false,
    filters: {
      q: '',
      status: 'all',
      reg_from: '',
      reg_to: '',
      login_from: '',
      login_to: '',
      orders: ''
    },
    formMode: null, // null | 'add' | 'edit'
    formSaving: false,
    formError: '',
    formSnapshot: null,
    form: null,
    formOrders: []
  };

  function emptyForm() {
    return {
      id: '',
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      preferred_language: 'en',
      street_name: '',
      house_number: '',
      apartment_number: '',
      floor: '',
      city: '',
      postal_code: '',
      country: 'Israel',
      delivery_notes: '',
      account_status: 'active',
      email_verified: false,
      marketing_consent: false,
      registration_date: '',
      last_login_at: '',
      updated_at: '',
      deactivated_at: '',
      total_orders: 0,
      completed_orders: 0,
      total_spent_ils: 0,
      most_recent_order_date: '',
      admin_notes: '',
      status_reason: '',
      last_modified_by: ''
    };
  }

  function buildFilterQueryString() {
    const params = new URLSearchParams();
    const f = cmState.filters;
    if (f.q) params.set('q', f.q);
    if (f.status && f.status !== 'all') params.set('status', f.status);
    if (f.reg_from) params.set('reg_from', f.reg_from);
    if (f.reg_to) params.set('reg_to', f.reg_to);
    if (f.login_from) params.set('login_from', f.login_from);
    if (f.login_to) params.set('login_to', f.login_to);
    if (f.orders) params.set('orders', f.orders);
    return params.toString();
  }

  function notify(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else alert(msg);
  }

  async function api(url, options = {}) {
    if (typeof window.apiFetch === 'function') return window.apiFetch(url, options);
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  const adminCustomers = {
    async load({ silent = false } = {}) {
      cmState.loading = true;
      if (!silent) this.render();
      try {
        const qs = buildFilterQueryString();
        const data = await api(`/api/admin/customers${qs ? '?' + qs : ''}`);
        cmState.customers = data.customers || [];
        cmState.stats = data.stats || cmState.stats;
        cmState.permissions = data.permissions || { can_write: true, can_export: true };
        cmState.loaded = true;
        if (cmState.selectedId && !cmState.customers.some((c) => String(c.id) === String(cmState.selectedId))) {
          cmState.selectedId = null;
        }
      } catch (err) {
        if (!silent) notify(err.message || 'Unable to load customer accounts.');
      } finally {
        cmState.loading = false;
        this.render();
      }
    },

    getSelectedCustomer() {
      if (!cmState.selectedId) return null;
      return cmState.customers.find((c) => String(c.id) === String(cmState.selectedId)) || null;
    },

    toggleSelect(customerId) {
      const idStr = String(customerId || '');
      cmState.selectedId = cmState.selectedId === idStr ? null : idStr;
      this.render();
    },

    toggleSearchPanel() {
      cmState.searchOpen = !cmState.searchOpen;
      this.render();
      if (cmState.searchOpen) {
        setTimeout(() => document.getElementById('adminCustSearchInput')?.focus(), 20);
      }
    },

    onSearchInput(val) {
      cmState.filters.q = val;
      cmState.dropdownOpen = Boolean(String(val || '').trim());
      this.renderDropdown();
      clearTimeout(this._searchTimer);
      this._searchTimer = setTimeout(() => this.load({ silent: true }), 180);
    },

    renderDropdown() {
      const dd = document.getElementById('adminCustSearchDropdown');
      if (!dd) return;
      const q = String(cmState.filters.q || '').trim().toLowerCase();
      if (!q || !cmState.dropdownOpen) {
        dd.style.display = 'none';
        return;
      }
      const matches = cmState.customers
        .filter((c) =>
          [c.id, c.first_name, c.last_name, c.full_name, c.email, c.phone]
            .map((v) => String(v || '').toLowerCase())
            .join(' ')
            .includes(q)
        )
        .slice(0, 8);

      if (matches.length === 0) {
        dd.innerHTML = `<div style="padding:10px 12px;font-size:0.84rem;color:var(--text-secondary);">${esc(cmT('no_customers'))}</div>`;
      } else {
        dd.innerHTML = matches
          .map(
            (c) => `
            <button
              type="button"
              class="admin-barcode-search-option"
              style="display:flex;justify-content:space-between;align-items:center;width:100%;text-align:start;padding:8px 12px;border:none;background:#FFF;border-bottom:1px solid var(--border);cursor:pointer;"
              onclick="adminCustomers.selectFromDropdown('${esc(c.id)}', '${esc(c.email)}')"
            >
              <span><strong>${esc(c.full_name)}</strong> <span dir="ltr" style="color:var(--text-secondary);font-size:0.8rem;">(${esc(c.email)})</span></span>
              <span dir="ltr" style="font-size:0.76rem;color:var(--dm-green);">${esc(c.phone || c.id.slice(0, 8))}</span>
            </button>
          `
          )
          .join('');
      }
      dd.style.display = 'block';
    },

    selectFromDropdown(customerId, email) {
      cmState.filters.q = email;
      cmState.selectedId = String(customerId);
      cmState.dropdownOpen = false;
      this.load();
    },

    onFilterChange(field, value) {
      cmState.filters[field] = value;
      this.load();
    },

    clearFilters() {
      cmState.filters = {
        q: '',
        status: 'all',
        reg_from: '',
        reg_to: '',
        login_from: '',
        login_to: '',
        orders: ''
      };
      cmState.dropdownOpen = false;
      this.load();
    },

    openAddForm() {
      if (!cmState.permissions.can_write) {
        notify('You do not have permission to perform this action.');
        return;
      }
      cmState.formMode = 'add';
      cmState.formError = '';
      cmState.form = emptyForm();
      cmState.formOrders = [];
      cmState.formSnapshot = JSON.stringify(cmState.form);
      this.render();
      setTimeout(() => document.getElementById('cmFirstName')?.focus(), 30);
    },

    async openEditForm(explicitId = null) {
      const targetId = String(explicitId || cmState.selectedId || '').trim();
      if (!targetId) return;
      cmState.selectedId = targetId;
      cmState.formMode = 'edit';
      cmState.formError = '';
      cmState.formSaving = false;
      try {
        const data = await api(`/api/admin/customers/${encodeURIComponent(targetId)}`);
        const c = data.customer;
        cmState.form = { ...emptyForm(), ...c };
        cmState.formOrders = data.orders || [];
        cmState.formSnapshot = JSON.stringify(cmState.form);
        this.render();
        setTimeout(() => document.getElementById('adminCustomerFormPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
      } catch (err) {
        cmState.formMode = null;
        notify(err.message || 'Unable to load customer details.');
      }
    },

    updateFormField(field, value) {
      if (!cmState.form) return;
      cmState.form[field] = value;
    },

    cancelForm() {
      if (cmState.form && cmState.formSnapshot && JSON.stringify(cmState.form) !== cmState.formSnapshot) {
        if (!window.confirm(cmT('unsaved_confirm'))) return;
      }
      cmState.formMode = null;
      cmState.form = null;
      cmState.formError = '';
      cmState.formSnapshot = null;
      this.render();
    },

    async saveForm(e) {
      e.preventDefault();
      if (!cmState.form || cmState.formSaving) return;
      cmState.formSaving = true;
      cmState.formError = '';
      this.render();

      try {
        if (cmState.formMode === 'add') {
          const res = await api('/api/admin/customers', {
            method: 'POST',
            body: JSON.stringify(cmState.form)
          });
          notify(res.message || 'Customer account successfully created.');
          cmState.formMode = null;
          cmState.form = null;
          cmState.formSnapshot = null;
          cmState.selectedId = res.customer?.id || null;
          await this.load();
        } else {
          const res = await api(`/api/admin/customers/${encodeURIComponent(cmState.form.id)}`, {
            method: 'PATCH',
            body: JSON.stringify(cmState.form)
          });
          notify(res.message || 'Customer information successfully updated.');
          cmState.formMode = null;
          cmState.form = null;
          cmState.formSnapshot = null;
          await this.load();
        }
      } catch (err) {
        cmState.formSaving = false;
        if (err.status === 409 && err.data?.code === 'DUPLICATE_CUSTOMER_EMAIL' && err.data?.existing_customer) {
          cmState.formError = err.message;
          this.render();
          if (window.confirm(cmT('dup_email_prompt'))) {
            cmState.formMode = null;
            cmState.form = null;
            cmState.formSnapshot = null;
            await this.openEditForm(err.data.existing_customer.id);
          }
          return;
        }
        cmState.formError = err.message || 'Unable to update customer information.';
        notify(cmState.formError);
        this.render();
      }
    },

    openStatusModal(actionType) {
      const cust = this.getSelectedCustomer();
      if (!cust) {
        notify('Please select a customer from the list first.');
        return;
      }
      const selRole = String(cust.role || 'customer').toLowerCase();
      if (
        actionType === 'remove' &&
        ['admin', 'super_admin', 'catalog_manager', 'fulfillment_staff', 'support_agent'].includes(selRole)
      ) {
        notify('Administrator accounts cannot be permanently deleted.');
        return;
      }
      const bd = document.getElementById('genericModalBackdrop');
      const content = document.getElementById('genericModalContent');
      if (!bd || !content) return;

      const isRemove = actionType === 'remove';
      const needsReason = actionType === 'suspend';
      const title =
        actionType === 'suspend'
          ? cmT('modal_suspend_title')
          : isRemove
          ? cmT('modal_remove_title')
          : cmT('modal_reactivate_title');
      const desc =
        actionType === 'suspend'
          ? cmT('modal_suspend_desc')
          : isRemove
          ? cmT('modal_remove_desc')
          : cmT('modal_reactivate_desc');
      const confirmLabel = isRemove ? cmT('modal_remove_confirm_btn') : cmT('confirm_btn');

      content.innerHTML = `
        <h3 style="margin-top:0;${isRemove ? 'color:var(--brand-red);' : ''}">${esc(title)}</h3>
        <div style="${isRemove ? 'background:#FFF1F0;border:1.5px solid #FFCCC7;color:#A8071A;padding:12px 14px;border-radius:8px;margin-bottom:14px;font-weight:700;' : 'font-size:0.9rem;color:var(--text-secondary);margin-bottom:12px;'}">
          ${esc(desc)}
        </div>
        <div style="background:var(--surface);padding:12px 14px;border-radius:8px;margin-bottom:14px;font-size:0.86rem;line-height:1.6;">
          <div><strong>${esc(cmT('col_id'))}:</strong> <code dir="ltr">${esc(cust.id)}</code></div>
          <div><strong>${esc(cmT('f_first_name').replace(' *', ''))} / ${esc(cmT('f_last_name').replace(' *', ''))}:</strong> ${esc(cust.full_name)}</div>
          <div><strong>${esc(cmT('col_email'))}:</strong> <span dir="ltr">${esc(cust.email)}</span></div>
        </div>
        ${
          needsReason
            ? `<div class="form-field">
                 <label for="cmStatusReasonInput">${esc(cmT('modal_reason_label'))}</label>
                 <textarea id="cmStatusReasonInput" rows="3" required style="width:100%;padding:8px;border:1.5px solid var(--dm-line-strong);border-radius:8px;" placeholder="${esc(cmT('modal_reason_ph'))}"></textarea>
               </div>`
            : ''
        }
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;">
          <button type="button" class="btn-outline" onclick="app.closeGenericModal()">${esc(cmT('btn_cancel'))}</button>
          <button type="button" id="cmConfirmStatusBtn" class="${actionType === 'reactivate' ? 'btn-primary' : 'btn-red'}" onclick="adminCustomers.confirmStatusAction('${esc(actionType)}', '${esc(cust.id)}')">${esc(confirmLabel)}</button>
        </div>
      `;
      bd.style.display = 'flex';
    },

    closeModal() {
      if (typeof window !== 'undefined' && window.app && typeof window.app.closeGenericModal === 'function') {
        window.app.closeGenericModal();
      }
      const bd = document.getElementById('genericModalBackdrop');
      if (bd) {
        bd.style.display = 'none';
        bd.classList.remove('open');
      }
      const content = document.getElementById('genericModalContent');
      if (content) content.innerHTML = '';
    },

    async confirmStatusAction(actionType, customerId) {
      if (this._actionInFlight) return;
      const reasonEl = document.getElementById('cmStatusReasonInput');
      const reason = reasonEl ? reasonEl.value.trim() : '';
      if (actionType === 'suspend' && !reason) {
        notify('Please enter a reason before confirming.');
        reasonEl?.focus();
        return;
      }
      const btn = document.getElementById('cmConfirmStatusBtn');
      this._actionInFlight = true;
      if (btn) {
        btn.disabled = true;
        if (actionType === 'remove') btn.textContent = cmT('modal_remove_deleting');
      }
      if (actionType === 'remove') {
        this.closeModal();
      }
      try {
        let res;
        if (actionType === 'suspend') {
          res = await api(`/api/admin/customers/${encodeURIComponent(customerId)}/suspend`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
        } else if (actionType === 'reactivate') {
          res = await api(`/api/admin/customers/${encodeURIComponent(customerId)}/reactivate`, {
            method: 'POST',
            body: JSON.stringify({ reason })
          });
        } else {
          res = await api(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
            method: 'DELETE'
          });
          // Immediately remove deleted customer from local list and clear selection
          cmState.customers = cmState.customers.filter((c) => String(c.id) !== String(customerId));
          cmState.selectedId = null;
          if (cmState.form && String(cmState.form.id) === String(customerId)) {
            cmState.formMode = null;
            cmState.form = null;
            cmState.formSnapshot = null;
          }
        }
        this.closeModal();
        notify(actionType === 'remove' ? cmT('msg_deleted_success') : res.message);
        await this.load();
      } catch (err) {
        if (btn) {
          btn.disabled = false;
          if (actionType === 'remove') btn.textContent = cmT('modal_remove_confirm_btn');
        }
        notify(err.message || 'Action failed.');
      } finally {
        this._actionInFlight = false;
      }
    },

    openPasswordResetModal(customerId, email, fullName) {
      const bd = document.getElementById('genericModalBackdrop');
      const content = document.getElementById('genericModalContent');
      if (!bd || !content) return;
      content.innerHTML = `
        <h3 style="margin-top:0;">${esc(cmT('modal_reset_title'))}</h3>
        <p style="font-size:0.9rem;color:var(--text-secondary);">${esc(cmT('modal_reset_desc'))}</p>
        <div style="background:var(--surface);padding:10px 12px;border-radius:8px;margin-bottom:14px;font-size:0.86rem;">
          <strong>${esc(fullName)}</strong> — <span dir="ltr">${esc(email)}</span>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn-outline" onclick="app.closeGenericModal()">${esc(cmT('btn_cancel'))}</button>
          <button type="button" class="btn-primary" onclick="adminCustomers.confirmPasswordReset('${esc(customerId)}')">${esc(cmT('confirm_btn'))}</button>
        </div>
      `;
      bd.style.display = 'flex';
    },

    async confirmPasswordReset(customerId) {
      try {
        const res = await api(`/api/admin/customers/${encodeURIComponent(customerId)}/reset-password`, {
          method: 'POST',
          body: JSON.stringify({})
        });
        this.closeModal();
        notify(res.message || 'Password reset email sent.');
      } catch (err) {
        notify(err.message || 'Unable to send password reset email.');
      }
    },

    async openCustomerOrdersModal(customerId) {
      const bd = document.getElementById('genericModalBackdrop');
      const content = document.getElementById('genericModalContent');
      if (!bd || !content) return;
      try {
        const data = await api(`/api/admin/customers/${encodeURIComponent(customerId)}/orders`);
        const cust = data.customer;
        const orders = data.orders || [];
        this._lastViewedOrders = orders;

        content.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <div>
              <h3 style="margin:0;">${esc(cmT('orders_modal_title'))}</h3>
              <div style="font-size:0.84rem;color:var(--text-secondary);">${esc(cust.full_name)} (<span dir="ltr">${esc(cust.email)}</span>)</div>
            </div>
            <button type="button" class="btn-outline" onclick="app.closeGenericModal()">${esc(cmT('close_btn'))}</button>
          </div>
          ${
            orders.length === 0
              ? `<p style="color:var(--text-secondary);">${esc(cmT('ord_no_orders'))}</p>`
              : `<div style="max-height:420px;overflow:auto;">
                   <table class="data-table">
                     <thead>
                       <tr>
                         <th>${esc(cmT('ord_col_num'))}</th>
                         <th>${esc(cmT('ord_col_date'))}</th>
                         <th>${esc(cmT('ord_col_value'))}</th>
                         <th>${esc(cmT('ord_col_pay'))}</th>
                         <th>${esc(cmT('ord_col_status'))}</th>
                         <th>${esc(cmT('ord_col_delivery'))}</th>
                         <th>${esc(cmT('ord_col_method'))}</th>
                         <th></th>
                       </tr>
                     </thead>
                     <tbody>
                       ${orders
                         .map(
                           (o, idx) => `
                           <tr>
                             <td dir="ltr"><strong>${esc(o.order_number)}</strong></td>
                             <td dir="ltr">${esc(fmtDate(o.created_at))}</td>
                             <td dir="ltr"><strong>₪${Number(o.total_amount ?? o.total_ils ?? 0).toFixed(2)}</strong></td>
                             <td>${esc(o.payment_status || 'unpaid')}</td>
                             <td>${esc(o.status || 'pending')}</td>
                             <td>${esc(o.tracking_number || o.status || 'pending')}</td>
                             <td>${esc(o.delivery_method || 'standard')}</td>
                             <td><button type="button" class="btn-outline" style="padding:3px 8px;font-size:0.75rem;" onclick="adminCustomers.showSingleOrderDetail(${idx})">${esc(cmT('ord_view_details'))}</button></td>
                           </tr>
                         `
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
          }
          <div id="cmSingleOrderDetailBox" style="margin-top:14px;"></div>
        `;
        bd.style.display = 'flex';
      } catch (err) {
        notify(err.message || 'Unable to load customer orders.');
      }
    },

    showSingleOrderDetail(idx) {
      const box = document.getElementById('cmSingleOrderDetailBox');
      const ord = (this._lastViewedOrders || [])[idx];
      if (!box || !ord) return;
      const items = ord.order_items || ord.items || [];
      box.innerHTML = `
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px;">
          <div style="font-weight:700;margin-bottom:6px;" dir="ltr">Order ${esc(ord.order_number)} — ₪${Number(ord.total_amount ?? ord.total_ils ?? 0).toFixed(2)}</div>
          <div style="font-size:0.82rem;color:var(--text-secondary);margin-bottom:8px;">
            ${esc(ord.delivery_address || ord.shipping_address?.street_address || '')} ${esc(ord.city || ord.shipping_address?.city || '')}
          </div>
          <ul style="margin:0;padding-inline-start:18px;font-size:0.82rem;">
            ${items
              .map(
                (it) =>
                  `<li>${esc(it.product_name || it.title || '')} × ${it.quantity} — <span dir="ltr">₪${Number(it.line_total ?? it.line_total_ils ?? Number(it.unit_price ?? it.unit_price_ils ?? 0) * Number(it.quantity || 1)).toFixed(2)}</span></li>`
              )
              .join('')}
          </ul>
        </div>
      `;
    },

    exportList(format = 'csv') {
      const qs = buildFilterQueryString();
      const url = `/api/admin/customers/export?format=${encodeURIComponent(format)}${qs ? '&' + qs : ''}`;
      window.location.href = url;
      notify(`Exporting customer list (${format.toUpperCase()})...`);
    },

    render() {
      const root = document.getElementById('adminCustomerManagementRoot');
      if (!root) return;

      const selected = this.getSelectedCustomer();
      const canWrite = Boolean(cmState.permissions?.can_write);
      const selStatus = String(selected?.account_status || '').toLowerCase();
      const selRole = String(selected?.role || 'customer').toLowerCase();
      const isProtectedAdmin = ['admin', 'super_admin', 'catalog_manager', 'fulfillment_staff', 'support_agent'].includes(selRole);
      const canSuspend = Boolean(selected && canWrite && ['active', 'pending_verification'].includes(selStatus));
      const canReactivate = Boolean(selected && canWrite && ['suspended', 'deactivated'].includes(selStatus));
      const canRemove = Boolean(selected && canWrite && !isProtectedAdmin);

      const st = cmState.stats;

      root.innerHTML = `
        <div class="card-panel" id="adminCustomerManagementPanel">
          <!-- Fixed Header & Management Action Buttons -->
          <div style="position:sticky;top:0;z-index:5;background:#FFFFFF;padding-bottom:12px;border-bottom:1px solid var(--border);margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
              <div>
                <h3 style="margin:0;">${esc(cmT('section_title'))}</h3>
                <div style="font-size:0.82rem;color:var(--text-secondary);margin-top:2px;">${esc(cmT('section_subtitle'))}</div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn-outline" style="padding:6px 12px;font-size:0.8rem;" ${cmState.permissions.can_export ? '' : 'disabled'} onclick="adminCustomers.exportList('csv')">${esc(cmT('btn_export_csv'))}</button>
                <button type="button" class="btn-outline" style="padding:6px 12px;font-size:0.8rem;" ${cmState.permissions.can_export ? '' : 'disabled'} onclick="adminCustomers.exportList('xls')">${esc(cmT('btn_export_xls'))}</button>
                <button type="button" class="btn-outline" style="padding:6px 12px;font-size:0.8rem;" onclick="adminCustomers.load()">↻ ${esc(cmT('btn_refresh'))}</button>
              </div>
            </div>

            <!-- 8 Dynamic Customer Management KPI Summary Cards -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:14px;">
              <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:var(--text-secondary);">${esc(cmT('kpi_total'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:var(--brand-forest);">${st.total_registered}</div>
              </div>
              <div style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:#166534;">${esc(cmT('kpi_active'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:#166534;">${st.active}</div>
              </div>
              <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:#92400E;">${esc(cmT('kpi_suspended'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:#92400E;">${st.suspended}</div>
              </div>
              <div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:#991B1B;">${esc(cmT('kpi_deactivated'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:#991B1B;">${st.deactivated}</div>
              </div>
              <div style="background:#F0F9FF;border:1px solid #BAE6FD;border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:#075985;">${esc(cmT('kpi_pending'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:#075985;">${st.pending_verification}</div>
              </div>
              <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:var(--text-secondary);">${esc(cmT('kpi_new_month'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:var(--dm-ink);">${st.new_this_month}</div>
              </div>
              <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:var(--text-secondary);">${esc(cmT('kpi_with_orders'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:var(--dm-green);">${st.with_orders}</div>
              </div>
              <div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 12px;">
                <div style="font-size:0.74rem;color:var(--text-secondary);">${esc(cmT('kpi_without_orders'))}</div>
                <div style="font-size:1.35rem;font-weight:800;color:var(--text-secondary);">${st.without_orders}</div>
              </div>
            </div>

            <!-- Customer Management Action Buttons -->
            <div class="admin-catalogue-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" ${canWrite ? '' : 'disabled'} onclick="adminCustomers.openAddForm()">${esc(cmT('btn_add'))}</button>
              <button type="button" class="btn-outline" ${selected && canWrite ? '' : 'disabled'} onclick="adminCustomers.openEditForm()">${esc(cmT('btn_edit'))}</button>
              <button type="button" class="btn-outline" onclick="adminCustomers.toggleSearchPanel()">🔍 ${esc(cmT('btn_search'))}</button>
              <button type="button" class="btn-outline" style="color:#B45309;border-color:#F59E0B;" ${canSuspend ? '' : 'disabled'} onclick="adminCustomers.openStatusModal('suspend')">${esc(cmT('btn_suspend'))}</button>
              <button type="button" class="btn-outline" style="color:#166534;border-color:#22C55E;" ${canReactivate ? '' : 'disabled'} onclick="adminCustomers.openStatusModal('reactivate')">${esc(cmT('btn_reactivate'))}</button>
              <button type="button" class="btn-outline" style="color:var(--brand-red);border-color:var(--brand-red);" ${canWrite ? '' : 'disabled'} onclick="adminCustomers.openStatusModal('remove')">${esc(cmT('btn_remove'))}</button>
            </div>
          </div>

          <!-- Dynamic Search & Filters -->
          ${
            cmState.searchOpen
              ? `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:14px;margin-bottom:14px;">
                   <div style="position:relative;margin-bottom:12px;">
                     <input
                       type="text"
                       id="adminCustSearchInput"
                       value="${esc(cmState.filters.q)}"
                       placeholder="${esc(cmT('search_placeholder'))}"
                       style="width:100%;padding:10px 12px;border:1.5px solid var(--dm-line-strong);border-radius:8px;box-sizing:border-box;"
                       oninput="adminCustomers.onSearchInput(this.value)"
                     />
                     <div
                       id="adminCustSearchDropdown"
                       style="display:none;position:absolute;top:100%;left:0;right:0;z-index:20;background:#FFF;border:1px solid var(--border);border-radius:8px;box-shadow:0 8px 20px rgba(0,0,0,0.12);max-height:240px;overflow-y:auto;"
                     ></div>
                   </div>
                   <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end;">
                     <div class="form-field" style="margin:0;">
                       <label style="font-size:0.78rem;">${esc(cmT('filter_status'))}</label>
                       <select onchange="adminCustomers.onFilterChange('status', this.value)">
                         <option value="all" ${cmState.filters.status === 'all' ? 'selected' : ''}>${esc(cmT('filter_all'))}</option>
                         <option value="active" ${cmState.filters.status === 'active' ? 'selected' : ''}>${esc(cmT('status_active'))}</option>
                         <option value="pending_verification" ${cmState.filters.status === 'pending_verification' ? 'selected' : ''}>${esc(cmT('status_pending_verification'))}</option>
                         <option value="suspended" ${cmState.filters.status === 'suspended' ? 'selected' : ''}>${esc(cmT('status_suspended'))}</option>
                         <option value="deactivated" ${cmState.filters.status === 'deactivated' ? 'selected' : ''}>${esc(cmT('status_deactivated'))}</option>
                       </select>
                     </div>
                     <div class="form-field" style="margin:0;">
                       <label style="font-size:0.78rem;">${esc(cmT('filter_orders'))}</label>
                       <select onchange="adminCustomers.onFilterChange('orders', this.value)">
                         <option value="" ${!cmState.filters.orders ? 'selected' : ''}>${esc(cmT('filter_orders_all'))}</option>
                         <option value="with_orders" ${cmState.filters.orders === 'with_orders' ? 'selected' : ''}>${esc(cmT('filter_orders_with'))}</option>
                         <option value="without_orders" ${cmState.filters.orders === 'without_orders' ? 'selected' : ''}>${esc(cmT('filter_orders_without'))}</option>
                       </select>
                     </div>
                     <div class="form-field" style="margin:0;">
                       <label style="font-size:0.78rem;">${esc(cmT('filter_reg_from'))}</label>
                       <input type="date" value="${esc(cmState.filters.reg_from)}" onchange="adminCustomers.onFilterChange('reg_from', this.value)" />
                     </div>
                     <div class="form-field" style="margin:0;">
                       <label style="font-size:0.78rem;">${esc(cmT('filter_reg_to'))}</label>
                       <input type="date" value="${esc(cmState.filters.reg_to)}" onchange="adminCustomers.onFilterChange('reg_to', this.value)" />
                     </div>
                     <div class="form-field" style="margin:0;">
                       <label style="font-size:0.78rem;">${esc(cmT('filter_login_from'))}</label>
                       <input type="date" value="${esc(cmState.filters.login_from)}" onchange="adminCustomers.onFilterChange('login_from', this.value)" />
                     </div>
                     <div class="form-field" style="margin:0;">
                       <label style="font-size:0.78rem;">${esc(cmT('filter_login_to'))}</label>
                       <input type="date" value="${esc(cmState.filters.login_to)}" onchange="adminCustomers.onFilterChange('login_to', this.value)" />
                     </div>
                     <div>
                       <button type="button" class="btn-outline" style="width:100%;" onclick="adminCustomers.clearFilters()">✕ ${esc(cmT('clear_filters'))}</button>
                     </div>
                   </div>
                 </div>`
              : ''
          }

          <!-- Add / Edit Customer Details Panel -->
          ${cmState.formMode && cmState.form ? this.renderCustomerFormPanel() : ''}

          <!-- 12-Column Scrollable Customer Listing Table (Max 10 Visible Rows, Sticky Headings) -->
          <div
            id="adminCustomersTableWrap"
            class="admin-catalogue-scroll-wrap ${cmState.customers.length <= 10 ? 'no-vscroll' : ''}"
            onscroll="adminCustomers._scrollTop = this.scrollTop"
          >
            <table class="data-table admin-catalogue-table admin-customers-table" style="margin:0;">
              <thead>
                <tr>
                  <th style="width:42px;text-align:center;">${esc(cmT('col_select'))}</th>
                  <th>${esc(cmT('col_id'))}</th>
                  <th>${esc(cmT('col_first_name'))}</th>
                  <th>${esc(cmT('col_last_name'))}</th>
                  <th>${esc(cmT('col_email'))}</th>
                  <th>${esc(cmT('col_phone'))}</th>
                  <th>${esc(cmT('col_reg_date'))}</th>
                  <th>${esc(cmT('col_last_login'))}</th>
                  <th style="text-align:center;">${esc(cmT('col_total_orders'))}</th>
                  <th style="text-align:right;">${esc(cmT('col_total_spent'))}</th>
                  <th>${esc(cmT('col_status'))}</th>
                  <th>${esc(cmT('col_actions'))}</th>
                </tr>
              </thead>
              <tbody>
                ${
                  cmState.customers.length === 0
                    ? `<tr><td colspan="12" style="text-align:center;padding:24px;color:var(--text-secondary);">${esc(cmT('no_customers'))}</td></tr>`
                    : cmState.customers
                        .map((c) => {
                          const isSel = String(cmState.selectedId || '') === String(c.id);
                          const stKey = `status_${String(c.account_status || 'active').toLowerCase()}`;
                          return `
                          <tr
                            data-customer-id="${esc(c.id)}"
                            class="${isSel ? 'admin-product-row-selected' : ''}"
                            style="cursor:pointer;"
                            onclick="adminCustomers.toggleSelect('${esc(c.id)}')"
                          >
                            <td style="text-align:center;" onclick="event.stopPropagation()">
                              <input
                                type="checkbox"
                                ${isSel ? 'checked' : ''}
                                aria-label="Select ${esc(c.full_name)}"
                                onchange="adminCustomers.toggleSelect('${esc(c.id)}')"
                              />
                            </td>
                            <td dir="ltr" title="${esc(c.id)}"><code style="font-size:0.74rem;">${esc(String(c.id).slice(0, 8))}</code></td>
                            <td><strong>${esc(c.first_name || '—')}</strong></td>
                            <td>${esc(c.last_name || '—')}</td>
                            <td dir="ltr">${esc(c.email)}</td>
                            <td dir="ltr">${esc(c.phone || '—')}</td>
                            <td dir="ltr" style="white-space:nowrap;">${esc(fmtDate(c.registration_date))}</td>
                            <td dir="ltr" style="font-size:0.78rem;white-space:nowrap;">${esc(fmtDateTime(c.last_login_at))}</td>
                            <td style="text-align:center;"><strong>${Number(c.total_orders || 0)}</strong></td>
                            <td dir="ltr" style="text-align:right;"><strong>₪${Number(c.total_spent_ils || 0).toFixed(2)}</strong></td>
                            <td>
                              <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;white-space:nowrap;${statusBadgeStyle(c.account_status)}">${esc(cmT(stKey))}</span>
                            </td>
                            <td style="white-space:nowrap;" onclick="event.stopPropagation()">
                              <button type="button" class="btn-outline" style="padding:3px 8px;font-size:0.74rem;" onclick="adminCustomers.openCustomerOrdersModal('${esc(c.id)}')">${esc(cmT('act_view_orders'))}</button>
                              <button type="button" class="btn-outline" style="padding:3px 8px;font-size:0.74rem;" ${canWrite ? '' : 'disabled'} onclick="adminCustomers.openPasswordResetModal('${esc(c.id)}', '${esc(c.email)}', '${esc(c.full_name)}')">${esc(cmT('act_reset_pw'))}</button>
                            </td>
                          </tr>
                        `;
                        })
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
      this.syncCustomersScrollContainer();
      const nextCustWrap = document.getElementById('adminCustomersTableWrap');
      if (nextCustWrap && this._scrollTop > 0 && cmState.customers.length > 10) {
        nextCustWrap.scrollTop = this._scrollTop;
      }
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => this.syncCustomersScrollContainer());
      }
      setTimeout(() => this.syncCustomersScrollContainer(), 180);
      if (!this._resizeListenerBound && typeof window !== 'undefined') {
        this._resizeListenerBound = true;
        window.addEventListener('resize', () => this.syncCustomersScrollContainer());
      }
    },

    syncCustomersScrollContainer() {
      const wrap = document.getElementById('adminCustomersTableWrap');
      if (!wrap) return;
      const table = wrap.querySelector('table.admin-customers-table');
      if (!table) return;
      const thead = table.querySelector('thead');
      const dataRows = Array.from(table.querySelectorAll('tbody tr[data-customer-id]'));
      const maxVisibleRows = 10;

      if (dataRows.length <= maxVisibleRows) {
        wrap.classList.add('no-vscroll');
        wrap.style.height = 'auto';
        wrap.style.maxHeight = 'none';
        wrap.style.overflowY = 'visible';
        wrap.scrollTop = 0;
        this._scrollTop = 0;
        return;
      }

      wrap.classList.remove('no-vscroll');
      wrap.style.overflowY = 'auto';

      const rawHeaderH = thead ? thead.getBoundingClientRect().height : 0;
      const headerHeight = rawHeaderH > 0 ? rawHeaderH : 44;
      const rowHeights = dataRows.map((tr) => {
        const h = tr.getBoundingClientRect().height;
        return h > 0 ? h : 46;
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
      const isSmallViewport = typeof window !== 'undefined' && window.innerWidth <= 1024;
      const viewportCap = isSmallViewport
        ? Math.max(320, Math.floor(window.innerHeight * 0.58))
        : targetHeight;
      const finalHeight = Math.min(targetHeight, viewportCap);

      wrap.style.height = `${finalHeight}px`;
      wrap.style.maxHeight = `${finalHeight}px`;
    },

    renderCustomerFormPanel() {
      const f = cmState.form;
      const isEdit = cmState.formMode === 'edit';
      return `
        <form id="adminCustomerFormPanel" onsubmit="adminCustomers.saveForm(event)" class="admin-add-product-panel" style="margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h4 style="margin:0;">${esc(isEdit ? cmT('panel_edit_title') : cmT('panel_add_title'))}</h4>
            ${isEdit ? `<code dir="ltr" style="font-size:0.78rem;">${esc(f.id)}</code>` : ''}
          </div>
          ${
            cmState.formError
              ? `<div role="alert" style="background:#FFF1F0;border:1px solid #FFCCC7;color:#A8071A;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:0.86rem;font-weight:600;">${esc(cmState.formError)}</div>`
              : ''
          }

          <h5 style="margin:10px 0 8px;color:var(--brand-forest);">${esc(cmT('sec_personal'))}</h5>
          <div class="form-grid-2">
            ${
              isEdit
                ? `<div class="form-field"><label>${esc(cmT('f_customer_id'))}</label><input type="text" dir="ltr" value="${esc(f.id)}" readonly disabled /></div>`
                : ''
            }
            <div class="form-field">
              <label for="cmFirstName">${esc(cmT('f_first_name'))}</label>
              <input type="text" id="cmFirstName" required value="${esc(f.first_name)}" oninput="adminCustomers.updateFormField('first_name', this.value)" />
            </div>
            <div class="form-field">
              <label for="cmLastName">${esc(cmT('f_last_name'))}</label>
              <input type="text" id="cmLastName" required value="${esc(f.last_name)}" oninput="adminCustomers.updateFormField('last_name', this.value)" />
            </div>
            <div class="form-field">
              <label for="cmEmail">${esc(cmT('f_email'))}</label>
              <input type="email" id="cmEmail" dir="ltr" required value="${esc(f.email)}" oninput="adminCustomers.updateFormField('email', this.value)" />
            </div>
            <div class="form-field">
              <label for="cmPhone">${esc(cmT('f_phone'))}</label>
              <input type="tel" id="cmPhone" dir="ltr" required value="${esc(f.phone)}" oninput="adminCustomers.updateFormField('phone', this.value)" placeholder="05X-XXXXXXX" />
            </div>
            <div class="form-field">
              <label for="cmLang">${esc(cmT('f_language'))}</label>
              <select id="cmLang" onchange="adminCustomers.updateFormField('preferred_language', this.value)">
                <option value="en" ${f.preferred_language === 'en' ? 'selected' : ''}>English (EN)</option>
                <option value="he" ${f.preferred_language === 'he' ? 'selected' : ''}>עברית (HE)</option>
                <option value="tl" ${f.preferred_language === 'tl' ? 'selected' : ''}>Filipino (TL)</option>
                <option value="th" ${f.preferred_language === 'th' ? 'selected' : ''}>ไทย (TH)</option>
                <option value="hi" ${f.preferred_language === 'hi' ? 'selected' : ''}>हिन्दी (HI)</option>
                <option value="si" ${f.preferred_language === 'si' ? 'selected' : ''}>සිංහල (SI)</option>
              </select>
            </div>
          </div>

          <h5 style="margin:12px 0 8px;color:var(--brand-forest);">${esc(cmT('sec_address'))}</h5>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;">
            <div class="form-field"><label>${esc(cmT('f_street'))}</label><input type="text" value="${esc(f.street_name)}" oninput="adminCustomers.updateFormField('street_name', this.value)" /></div>
            <div class="form-field"><label>${esc(cmT('f_house'))}</label><input type="text" dir="ltr" value="${esc(f.house_number)}" oninput="adminCustomers.updateFormField('house_number', this.value)" /></div>
            <div class="form-field"><label>${esc(cmT('f_apt'))}</label><input type="text" dir="ltr" value="${esc(f.apartment_number)}" oninput="adminCustomers.updateFormField('apartment_number', this.value)" /></div>
            <div class="form-field"><label>${esc(cmT('f_floor'))}</label><input type="text" dir="ltr" value="${esc(f.floor)}" oninput="adminCustomers.updateFormField('floor', this.value)" /></div>
            <div class="form-field"><label>${esc(cmT('f_city'))}</label><input type="text" value="${esc(f.city)}" oninput="adminCustomers.updateFormField('city', this.value)" /></div>
            <div class="form-field"><label>${esc(cmT('f_postal'))}</label><input type="text" dir="ltr" value="${esc(f.postal_code)}" oninput="adminCustomers.updateFormField('postal_code', this.value)" /></div>
            <div class="form-field"><label>${esc(cmT('f_country'))}</label><input type="text" value="Israel" readonly disabled /></div>
          </div>
          <div class="form-field">
            <label>${esc(cmT('f_delivery_notes'))}</label>
            <input type="text" value="${esc(f.delivery_notes)}" oninput="adminCustomers.updateFormField('delivery_notes', this.value)" />
          </div>

          ${
            isEdit
              ? `
                <h5 style="margin:12px 0 8px;color:var(--brand-forest);">${esc(cmT('sec_account'))}</h5>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
                  <div class="form-field"><label>${esc(cmT('f_reg_date'))}</label><input type="text" dir="ltr" value="${esc(fmtDateTime(f.registration_date))}" readonly disabled /></div>
                  <div class="form-field"><label>${esc(cmT('f_last_login'))}</label><input type="text" dir="ltr" value="${esc(fmtDateTime(f.last_login_at))}" readonly disabled /></div>
                  <div class="form-field">
                    <label>${esc(cmT('f_account_status'))}</label>
                    <select onchange="adminCustomers.updateFormField('account_status', this.value)">
                      <option value="active" ${f.account_status === 'active' ? 'selected' : ''}>${esc(cmT('status_active'))}</option>
                      <option value="pending_verification" ${f.account_status === 'pending_verification' ? 'selected' : ''}>${esc(cmT('status_pending_verification'))}</option>
                      <option value="suspended" ${f.account_status === 'suspended' ? 'selected' : ''}>${esc(cmT('status_suspended'))}</option>
                      <option value="deactivated" ${f.account_status === 'deactivated' ? 'selected' : ''}>${esc(cmT('status_deactivated'))}</option>
                    </select>
                  </div>
                  <div class="form-field"><label>${esc(cmT('f_last_modified'))}</label><input type="text" dir="ltr" value="${esc(fmtDateTime(f.updated_at))}" readonly disabled /></div>
                  ${
                    f.deactivated_at
                      ? `<div class="form-field"><label>${esc(cmT('f_deactivated_at'))}</label><input type="text" dir="ltr" value="${esc(fmtDateTime(f.deactivated_at))}" readonly disabled /></div>`
                      : ''
                  }
                </div>
                <div style="display:flex;gap:18px;flex-wrap:wrap;margin:8px 0 12px;font-size:0.86rem;">
                  <label><input type="checkbox" ${f.email_verified ? 'checked' : ''} onchange="adminCustomers.updateFormField('email_verified', this.checked)" /> ${esc(cmT('f_email_verified'))}</label>
                  <label><input type="checkbox" ${f.marketing_consent ? 'checked' : ''} onchange="adminCustomers.updateFormField('marketing_consent', this.checked)" /> ${esc(cmT('f_marketing'))}</label>
                </div>

                <h5 style="margin:12px 0 8px;color:var(--brand-forest);">${esc(cmT('sec_purchase'))}</h5>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;background:var(--surface);padding:10px 12px;border-radius:8px;margin-bottom:12px;font-size:0.84rem;">
                  <div><strong>${esc(cmT('f_total_orders'))}:</strong> ${Number(f.total_orders || 0)}</div>
                  <div><strong>${esc(cmT('f_completed_orders'))}:</strong> ${Number(f.completed_orders || 0)}</div>
                  <div><strong>${esc(cmT('f_total_spent'))}:</strong> <span dir="ltr">₪${Number(f.total_spent_ils || 0).toFixed(2)}</span></div>
                  <div><strong>${esc(cmT('f_recent_order'))}:</strong> <span dir="ltr">${esc(fmtDate(f.most_recent_order_date))}</span></div>
                </div>
              `
              : `<div style="margin:8px 0 12px;font-size:0.86rem;">
                   <label><input type="checkbox" ${f.marketing_consent ? 'checked' : ''} onchange="adminCustomers.updateFormField('marketing_consent', this.checked)" /> ${esc(cmT('f_marketing'))}</label>
                 </div>`
          }

          <h5 style="margin:12px 0 8px;color:var(--brand-forest);">${esc(cmT('sec_admin'))}</h5>
          <div class="form-grid-2">
            <div class="form-field">
              <label>${esc(cmT('f_admin_notes'))}</label>
              <textarea rows="2" style="width:100%;padding:8px;border:1.5px solid var(--dm-line-strong);border-radius:8px;" oninput="adminCustomers.updateFormField('admin_notes', this.value)">${esc(f.admin_notes)}</textarea>
            </div>
            <div class="form-field">
              <label>${esc(cmT('f_status_reason'))}</label>
              <textarea rows="2" style="width:100%;padding:8px;border:1.5px solid var(--dm-line-strong);border-radius:8px;" oninput="adminCustomers.updateFormField('status_reason', this.value)">${esc(f.status_reason)}</textarea>
            </div>
          </div>
          ${
            isEdit && f.last_modified_by
              ? `<div style="font-size:0.8rem;color:var(--text-secondary);margin-bottom:10px;">${esc(cmT('f_modified_by'))}: <strong dir="ltr">${esc(f.last_modified_by)}</strong></div>`
              : ''
          }

          <div class="admin-form-footer-actions">
            <button type="button" class="btn-outline" onclick="adminCustomers.cancelForm()">${esc(cmT('btn_cancel'))}</button>
            <button type="submit" class="btn-primary" ${cmState.formSaving ? 'disabled' : ''}>${esc(cmState.formSaving ? cmT('saving') : cmT('btn_save'))}</button>
          </div>
        </form>
      `;
    }
  };

  window.adminCustomers = adminCustomers;
})();
