/* =========================================================
   LEDGER — script.js
   Vanilla JS. Data lives in LocalStorage (one bucket per user on
   this device) and, for signed-in users, in Firestore at
   ledgerUsers/{uid}. Account balances are always DERIVED:
       balance = opening balance + income - expense + transfers in - transfers out
   so editing/deleting anything can never corrupt a balance.
   ========================================================= */

(function () {
  "use strict";

  /* ---------------------------------------------------------
     Constants
  --------------------------------------------------------- */
  const TZ = "Asia/Kolkata";
  const SCHEMA = 2;
  const KEY_PREFIX = "ledger_state_v2:";
  const LEGACY_KEY = "ledger_state_v1";
  const PREFS_KEY = "ledger_ui_prefs";
  const GUEST_FLAG = "ledger_guest_session";
  const MAX_CLOUD_BYTES = 900000; // Firestore documents are limited to 1 MiB
  const DEFAULT_AVATAR = "assets/icons/user.svg";

  const CATEGORIES = [
    { id: "food", icon: "fa-utensils", color: "#E2574C" },
    { id: "shopping", icon: "fa-bag-shopping", color: "#C9A24B" },
    { id: "bills", icon: "fa-file-invoice", color: "#7C8CF8" },
    { id: "transport", icon: "fa-car", color: "#4EA1F3" },
    { id: "entertainment", icon: "fa-film", color: "#D06BE8" },
    { id: "medical", icon: "fa-kit-medical", color: "#F06BA8" },
    { id: "education", icon: "fa-graduation-cap", color: "#43C6B0" },
    { id: "salary", icon: "fa-sack-dollar", color: "#2FB8A0" },
    { id: "investment", icon: "fa-chart-line", color: "#31A9E0" },
    { id: "other", icon: "fa-ellipsis", color: "#9CA4B4" }
  ];
  const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

  const ACCOUNT_ICONS = {
    cash: "fa-money-bill-wave",
    bank: "fa-building-columns",
    upi: "fa-mobile-screen",
    card: "fa-credit-card",
    wallet: "fa-wallet"
  };

  const LOCALES = { en: "en-IN", hi: "hi-IN", es: "es-ES", fr: "fr-FR" };
  const CURRENCIES = ["₹", "$", "€", "£", "¥"];
  const THEMES = ["dark", "light", "system"];

  /* ---------------------------------------------------------
     Translations (en / hi / es / fr). Missing keys fall back to English.
  --------------------------------------------------------- */
  const I18N = {
    en: {
      brandSub: "Quiet, precise money-keeping.",
      signIn: "Sign in", createAccount: "Create account", email: "Email", password: "Password",
      rememberMe: "Remember me", forgotPassword: "Forgot password?", continue: "Continue", or: "or",
      continueGoogle: "Continue with Google", continueGuest: "Continue as guest (this device only)",
      authWorking: "Please wait…",
      errEnterEmail: "Enter your email first", errEnterPassword: "Enter your password",
      errPasswordShort: "Password must be at least 6 characters",
      errUnavailable: "Sign-in is unavailable: {reason}",
      verificationSent: "Verification email sent to {email}. Check your inbox and spam folder.",
      verificationFailed: "Account created, but the verification email could not be sent. Use “Send verification email” in Profile.",
      resetSent: "If an account exists for {email}, a password reset email has been sent.",
      welcome: "Welcome, {name}",
      err_invalidCredential: "Incorrect email or password.",
      err_emailInUse: "An account with this email already exists. Try signing in.",
      err_weakPassword: "That password is too weak. Use at least 6 characters.",
      err_invalidEmail: "That email address looks invalid.",
      err_tooMany: "Too many attempts. Please wait a moment and try again.",
      err_network: "Network error. Check your connection and try again.",
      err_popupClosed: "Google sign-in was cancelled.",
      err_popupBlocked: "Your browser blocked the Google sign-in popup. Allow popups and try again.",
      err_notAllowed: "This sign-in method is not enabled in your Firebase project.",
      err_domain: "This domain is not authorised in Firebase (Authentication → Settings → Authorized domains).",
      err_unsupportedEnv: "Google sign-in needs the app to be served over http(s), not opened as a file.",
      err_requiresRecent: "Please sign out, sign in again, then retry.",
      err_disabled: "This account has been disabled.",
      err_generic: "Something went wrong: {msg}",
      greetMorning: "Good morning", greetAfternoon: "Good afternoon", greetEvening: "Good evening", friend: "Friend",
      totalBalance: "Total balance", incomeMonth: "Income · this month", expenseMonth: "Expense · this month",
      monthlyBudget: "Monthly budget", notSet: "Not set",
      budgetLeft: "{spent} of {budget} · {left} left", budgetOver: "{spent} of {budget} · {over} over",
      daily: "Daily", calendar: "Calendar", today: "Today",
      noTxToday: "No transactions today. Tap + to add one.", noTxDate: "No transactions on this date.",
      monthlyExpenses: "Monthly expenses", selectDate: "Select a date",
      analytics: "Analytics", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly", custom: "Custom",
      allCategories: "All categories", categoryBreakdown: "Category breakdown", incomeVsExpense: "Income vs expense",
      spendingTrend: "Spending trend (6 months)", rangeFrom: "From", rangeTo: "To", net: "Net", noData: "No data",
      invalidRange: "“From” date must not be after “To” date",
      accounts: "Accounts", totalAcross: "Total across accounts", transferBetween: "Transfer between accounts",
      noAccounts: "No accounts yet.", inLabel: "In", outLabel: "Out",
      bills: "Bills", all: "All", upcoming: "Upcoming", overdue: "Overdue", paid: "Paid",
      noBillsYet: "No bills yet. Add your first recurring bill.", noBills: "No bills here.",
      markPaid: "Mark paid", undoPayment: "Undo payment", dueOn: "Due {date}", monthlyTag: "Monthly",
      inbox: "Inbox", markAllRead: "Mark all read", caughtUp: "You're all caught up.",
      settings: "Settings", preferences: "Preferences", currency: "Currency", language: "Language", theme: "Theme",
      themeDark: "Dark", themeLight: "Light", themeSystem: "System", notifications: "Notifications",
      save: "Save", backupData: "Backup & data", cloudSync: "Cloud sync", restoreBackup: "Restore from backup file",
      backupJson: "Backup (JSON)", signOut: "Sign out",
      localNote: "Data on this device is stored in your browser without encryption. Anyone with access to this browser profile could read it. Never use this app on a shared computer without signing out, and keep backup files private. Passwords are never stored here.",
      syncOff: "Off", syncGuest: "Sign in to enable", syncReady: "Synced", syncing: "Syncing…",
      syncOffline: "Offline – will retry", syncingData: "Syncing your data…",
      syncPullFailed: "Could not reach the cloud. Working offline; changes will sync when you're back online.",
      syncOnToast: "Cloud sync enabled", syncOffToast: "Cloud sync disabled",
      syncGuestToast: "Sign in with an account to use cloud sync",
      syncTooBig: "Your data is too large to sync to the cloud. Export a backup and remove old items.",
      syncDenied: "Cloud sync was blocked by your Firestore security rules. Check the rules in the Firebase console.",
      adoptGuestData: "This account has no cloud data yet. Upload the guest data found on this device to your account?",
      profile: "Profile", displayName: "Display name", yourName: "Your name", saveChanges: "Save changes",
      changePassword: "Change password", currentPassword: "Current password", newPassword: "New password",
      updatePassword: "Update password", emailVerified: "Email verified", emailNotVerified: "Email not verified",
      sendVerification: "Send verification email", checkVerified: "I've verified",
      guestUser: "Guest User", guestEmail: "Guest · stored on this device only",
      navHome: "Home", navAnalytics: "Analytics", navAccounts: "Accounts", navBills: "Bills", navInbox: "Inbox",
      addTransaction: "Add transaction", editTransaction: "Edit transaction", expense: "Expense", income: "Income",
      amount: "Amount", category: "Category", account: "Account", date: "Date", time: "Time",
      note: "Note", optionalNote: "Optional note", cancel: "Cancel",
      addAccount: "Add account", editAccount: "Edit account", accountName: "Account name",
      accountNamePh: "e.g. HDFC Savings", type: "Type", openingBalance: "Opening balance",
      typeCash: "Cash", typeBank: "Bank", typeUpi: "UPI", typeCard: "Credit Card", typeWallet: "Wallet",
      transferMoney: "Transfer money", fromLabel: "From", toLabel: "To", transfer: "Transfer",
      addBill: "Add bill", editBill: "Edit bill", billName: "Bill name", billNamePh: "e.g. Electricity",
      dueDate: "Due date", repeatMonthly: "Repeat monthly", payFrom: "Pay from account",
      search: "Search", searchPh: "Search note, category or account…", allTypes: "All types",
      cat_food: "Food", cat_shopping: "Shopping", cat_bills: "Bills", cat_transport: "Transport",
      cat_entertainment: "Entertainment", cat_medical: "Medical", cat_education: "Education",
      cat_salary: "Salary", cat_investment: "Investment", cat_other: "Other",
      transferTitle: "Transfer", delete: "Delete", edit: "Edit",
      txAdded: "Transaction added", txUpdated: "Transaction updated", txDeleted: "Transaction deleted",
      invalidAmount: "Enter a valid amount greater than zero", invalidDate: "Enter a valid date",
      addAccountFirst: "Add an account first", chooseAccount: "Choose an account",
      nameEmpty: "Name can't be empty", profileUpdated: "Profile updated",
      passwordUpdated: "Password updated", fillPasswords: "Fill in both password fields",
      passwordSame: "New password must be different from the current one",
      noPasswordLogin: "This account signs in with Google, so it has no password to change.",
      guestNoPassword: "Guest mode has no password.",
      accountAdded: "Account added", accountUpdated: "Account updated", accountDeleted: "Account deleted",
      accDeleteLinked: "This account has transactions or transfers. Delete or move them first.",
      accDeleteBills: "This account is used by unpaid or recurring bills. Change those bills first.",
      accDeleteConfirm: "This account has an opening balance of {amount} and no transactions. Deleting it removes that amount from your total. Delete anyway?",
      needTwoAccounts: "You need at least two accounts to transfer",
      accKeepOne: "Keep at least one account.",
      sameAccount: "Choose two different accounts",
      insufficient: "Insufficient balance in {name} ({balance} available)",
      transferDone: "Transfer complete", transferNotif: "{amount} moved from {from} to {to}",
      transferDeleted: "Transfer deleted",
      billAdded: "Bill added", billUpdated: "Bill updated", billDeleted: "Bill deleted",
      billPaid: "Bill paid and recorded as an expense", billUnpaid: "Payment undone",
      billReminder: "Bill reminder set", billPaidFirst: "Undo the payment before editing this bill",
      billPickAccount: "Choose which account pays this bill first",
      billUndoConfirm: "Undo this payment? The expense transaction will be removed.",
      recurringCreated: "{count} recurring bill(s) created",
      txNotif: "Transaction added", budgetExceeded: "Budget exceeded", budgetExceededDesc: "You've spent past your monthly budget.",
      budgetSaved: "Budget saved", invalidBudget: "Enter a valid budget (0 or more)",
      langChanged: "Language changed",
      csvExported: "CSV exported", excelExported: "Excel file exported", jsonExported: "Backup file saved",
      pdfReady: "Choose “Save as PDF” in the print dialog", popupBlocked: "Allow popups to export a PDF",
      restoreConfirm: "Replace ALL data on this device (and in your cloud account, if sync is on) with this backup?",
      restored: "Backup restored", invalidBackup: "Invalid backup file",
      storageFull: "Could not save on this device (storage full or blocked)",
      deleteTxConfirm: "Delete this transaction?",
      verifyNeedsLogin: "Sign in to manage email verification",
      verifyAlready: "Your email is already verified", verifyStill: "Not verified yet. Open the link in the email first.",
      verifyConfirmed: "Email verified. Thank you!",
      avatarBad: "Please choose an image file", avatarTooBig: "Image is too large (max 5 MB)",
      authBanner: "Cloud sign-in is unavailable: {reason} You can still use guest mode on this device."
    },
    hi: {
      brandSub: "शांत और सटीक पैसों का हिसाब।",
      signIn: "साइन इन", createAccount: "खाता बनाएँ", email: "ईमेल", password: "पासवर्ड",
      rememberMe: "मुझे याद रखें", forgotPassword: "पासवर्ड भूल गए?", continue: "जारी रखें", or: "या",
      continueGoogle: "Google से जारी रखें", continueGuest: "अतिथि के रूप में जारी रखें (केवल इस डिवाइस पर)",
      authWorking: "कृपया प्रतीक्षा करें…",
      errEnterEmail: "पहले अपना ईमेल दर्ज करें", errEnterPassword: "अपना पासवर्ड दर्ज करें",
      errPasswordShort: "पासवर्ड कम से कम 6 अक्षरों का होना चाहिए",
      errUnavailable: "साइन-इन उपलब्ध नहीं है: {reason}",
      verificationSent: "{email} पर सत्यापन ईमेल भेजा गया। इनबॉक्स और स्पैम देखें।",
      verificationFailed: "खाता बन गया, पर सत्यापन ईमेल नहीं भेजा जा सका। प्रोफ़ाइल में “सत्यापन ईमेल भेजें” का उपयोग करें।",
      resetSent: "यदि {email} का खाता मौजूद है, तो पासवर्ड रीसेट ईमेल भेज दिया गया है।",
      welcome: "स्वागत है, {name}",
      err_invalidCredential: "ईमेल या पासवर्ड गलत है।",
      err_emailInUse: "इस ईमेल से खाता पहले से मौजूद है। साइन इन करें।",
      err_weakPassword: "पासवर्ड बहुत कमज़ोर है। कम से कम 6 अक्षर रखें।",
      err_invalidEmail: "यह ईमेल पता सही नहीं लगता।",
      err_tooMany: "बहुत अधिक प्रयास। कुछ देर बाद पुनः प्रयास करें।",
      err_network: "नेटवर्क त्रुटि। कनेक्शन जाँचकर पुनः प्रयास करें।",
      err_popupClosed: "Google साइन-इन रद्द कर दिया गया।",
      err_popupBlocked: "ब्राउज़र ने Google साइन-इन पॉपअप रोक दिया। पॉपअप की अनुमति देकर पुनः प्रयास करें।",
      err_notAllowed: "यह साइन-इन तरीका आपके Firebase प्रोजेक्ट में चालू नहीं है।",
      err_domain: "यह डोमेन Firebase में अधिकृत नहीं है (Authentication → Settings → Authorized domains)।",
      err_unsupportedEnv: "Google साइन-इन के लिए ऐप http(s) से चलना चाहिए, फ़ाइल की तरह नहीं खुलना चाहिए।",
      err_requiresRecent: "कृपया साइन आउट करके दोबारा साइन इन करें, फिर प्रयास करें।",
      err_disabled: "यह खाता अक्षम कर दिया गया है।",
      err_generic: "कुछ गलत हो गया: {msg}",
      greetMorning: "सुप्रभात", greetAfternoon: "नमस्कार", greetEvening: "शुभ संध्या", friend: "मित्र",
      totalBalance: "कुल शेष", incomeMonth: "आय · इस माह", expenseMonth: "खर्च · इस माह",
      monthlyBudget: "मासिक बजट", notSet: "सेट नहीं",
      budgetLeft: "{budget} में से {spent} · {left} शेष", budgetOver: "{budget} में से {spent} · {over} अधिक",
      daily: "दैनिक", calendar: "कैलेंडर", today: "आज",
      noTxToday: "आज कोई लेन-देन नहीं। जोड़ने के लिए + दबाएँ।", noTxDate: "इस तारीख़ पर कोई लेन-देन नहीं।",
      monthlyExpenses: "मासिक खर्च", selectDate: "तारीख़ चुनें",
      analytics: "विश्लेषण", weekly: "साप्ताहिक", monthly: "मासिक", yearly: "वार्षिक", custom: "कस्टम",
      allCategories: "सभी श्रेणियाँ", categoryBreakdown: "श्रेणी अनुसार विवरण", incomeVsExpense: "आय बनाम खर्च",
      spendingTrend: "खर्च का रुझान (6 माह)", rangeFrom: "से", rangeTo: "तक", net: "शुद्ध", noData: "कोई डेटा नहीं",
      invalidRange: "“से” तारीख़ “तक” तारीख़ के बाद नहीं हो सकती",
      accounts: "खाते", totalAcross: "सभी खातों का कुल", transferBetween: "खातों के बीच ट्रांसफ़र",
      noAccounts: "अभी कोई खाता नहीं।", inLabel: "आया", outLabel: "गया",
      bills: "बिल", all: "सभी", upcoming: "आगामी", overdue: "बकाया", paid: "भुगतान किया",
      noBillsYet: "अभी कोई बिल नहीं। अपना पहला बिल जोड़ें।", noBills: "यहाँ कोई बिल नहीं।",
      markPaid: "भुगतान चिह्नित करें", undoPayment: "भुगतान वापस लें", dueOn: "देय {date}", monthlyTag: "मासिक",
      inbox: "इनबॉक्स", markAllRead: "सभी पढ़ा हुआ करें", caughtUp: "सब कुछ देख लिया गया।",
      settings: "सेटिंग्स", preferences: "प्राथमिकताएँ", currency: "मुद्रा", language: "भाषा", theme: "थीम",
      themeDark: "गहरा", themeLight: "हल्का", themeSystem: "सिस्टम", notifications: "सूचनाएँ",
      save: "सहेजें", backupData: "बैकअप और डेटा", cloudSync: "क्लाउड सिंक", restoreBackup: "बैकअप फ़ाइल से पुनर्स्थापित करें",
      backupJson: "बैकअप (JSON)", signOut: "साइन आउट",
      localNote: "इस डिवाइस का डेटा आपके ब्राउज़र में बिना एन्क्रिप्शन के रखा जाता है। इस ब्राउज़र प्रोफ़ाइल तक पहुँच वाला कोई भी इसे पढ़ सकता है। साझा कंप्यूटर पर साइन आउट किए बिना ऐप का उपयोग न करें और बैकअप फ़ाइलें निजी रखें। पासवर्ड यहाँ कभी सहेजे नहीं जाते।",
      syncOff: "बंद", syncGuest: "चालू करने के लिए साइन इन करें", syncReady: "सिंक हो गया", syncing: "सिंक हो रहा है…",
      syncOffline: "ऑफ़लाइन – पुनः प्रयास होगा", syncingData: "आपका डेटा सिंक हो रहा है…",
      syncPullFailed: "क्लाउड से संपर्क नहीं हो सका। ऑफ़लाइन चल रहा है; ऑनलाइन होने पर बदलाव सिंक होंगे।",
      syncOnToast: "क्लाउड सिंक चालू", syncOffToast: "क्लाउड सिंक बंद",
      syncGuestToast: "क्लाउड सिंक के लिए खाते से साइन इन करें",
      syncTooBig: "आपका डेटा क्लाउड पर सिंक करने के लिए बहुत बड़ा है। बैकअप निर्यात करें और पुराने आइटम हटाएँ।",
      syncDenied: "Firestore सुरक्षा नियमों ने क्लाउड सिंक रोक दिया। Firebase कंसोल में नियम जाँचें।",
      adoptGuestData: "इस खाते में अभी क्लाउड डेटा नहीं है। इस डिवाइस पर मिला अतिथि डेटा आपके खाते में अपलोड करें?",
      profile: "प्रोफ़ाइल", displayName: "प्रदर्शित नाम", yourName: "आपका नाम", saveChanges: "बदलाव सहेजें",
      changePassword: "पासवर्ड बदलें", currentPassword: "वर्तमान पासवर्ड", newPassword: "नया पासवर्ड",
      updatePassword: "पासवर्ड अपडेट करें", emailVerified: "ईमेल सत्यापित", emailNotVerified: "ईमेल सत्यापित नहीं",
      sendVerification: "सत्यापन ईमेल भेजें", checkVerified: "मैंने सत्यापित कर लिया",
      guestUser: "अतिथि उपयोगकर्ता", guestEmail: "अतिथि · केवल इस डिवाइस पर",
      navHome: "होम", navAnalytics: "विश्लेषण", navAccounts: "खाते", navBills: "बिल", navInbox: "इनबॉक्स",
      addTransaction: "लेन-देन जोड़ें", editTransaction: "लेन-देन बदलें", expense: "खर्च", income: "आय",
      amount: "राशि", category: "श्रेणी", account: "खाता", date: "तारीख़", time: "समय",
      note: "टिप्पणी", optionalNote: "वैकल्पिक टिप्पणी", cancel: "रद्द करें",
      addAccount: "खाता जोड़ें", editAccount: "खाता बदलें", accountName: "खाते का नाम",
      accountNamePh: "जैसे HDFC बचत", type: "प्रकार", openingBalance: "प्रारंभिक शेष",
      typeCash: "नकद", typeBank: "बैंक", typeUpi: "UPI", typeCard: "क्रेडिट कार्ड", typeWallet: "वॉलेट",
      transferMoney: "पैसे ट्रांसफ़र करें", fromLabel: "से", toLabel: "को", transfer: "ट्रांसफ़र",
      addBill: "बिल जोड़ें", editBill: "बिल बदलें", billName: "बिल का नाम", billNamePh: "जैसे बिजली",
      dueDate: "देय तिथि", repeatMonthly: "हर माह दोहराएँ", payFrom: "भुगतान खाता",
      search: "खोजें", searchPh: "टिप्पणी, श्रेणी या खाता खोजें…", allTypes: "सभी प्रकार",
      cat_food: "भोजन", cat_shopping: "खरीदारी", cat_bills: "बिल", cat_transport: "यात्रा",
      cat_entertainment: "मनोरंजन", cat_medical: "चिकित्सा", cat_education: "शिक्षा",
      cat_salary: "वेतन", cat_investment: "निवेश", cat_other: "अन्य",
      transferTitle: "ट्रांसफ़र", delete: "हटाएँ", edit: "बदलें",
      txAdded: "लेन-देन जोड़ा गया", txUpdated: "लेन-देन अपडेट हुआ", txDeleted: "लेन-देन हटाया गया",
      invalidAmount: "शून्य से अधिक मान्य राशि दर्ज करें", invalidDate: "मान्य तारीख़ दर्ज करें",
      addAccountFirst: "पहले एक खाता जोड़ें", chooseAccount: "खाता चुनें",
      nameEmpty: "नाम खाली नहीं हो सकता", profileUpdated: "प्रोफ़ाइल अपडेट हुई",
      passwordUpdated: "पासवर्ड अपडेट हुआ", fillPasswords: "दोनों पासवर्ड भरें",
      passwordSame: "नया पासवर्ड वर्तमान से अलग होना चाहिए",
      noPasswordLogin: "यह खाता Google से साइन इन करता है, इसलिए बदलने के लिए पासवर्ड नहीं है।",
      guestNoPassword: "अतिथि मोड में पासवर्ड नहीं होता।",
      accountAdded: "खाता जोड़ा गया", accountUpdated: "खाता अपडेट हुआ", accountDeleted: "खाता हटाया गया",
      accDeleteLinked: "इस खाते में लेन-देन या ट्रांसफ़र हैं। पहले उन्हें हटाएँ या बदलें।",
      accDeleteBills: "यह खाता अवैतनिक या आवर्ती बिलों में उपयोग हो रहा है। पहले वे बिल बदलें।",
      accDeleteConfirm: "इस खाते का प्रारंभिक शेष {amount} है और कोई लेन-देन नहीं। हटाने पर यह राशि कुल से घट जाएगी। फिर भी हटाएँ?",
      needTwoAccounts: "ट्रांसफ़र के लिए कम से कम दो खाते चाहिए",
      accKeepOne: "कम से कम एक खाता रखें।",
      sameAccount: "दो अलग खाते चुनें",
      insufficient: "{name} में पर्याप्त शेष नहीं ({balance} उपलब्ध)",
      transferDone: "ट्रांसफ़र पूर्ण", transferNotif: "{from} से {to} में {amount} भेजे गए",
      transferDeleted: "ट्रांसफ़र हटाया गया",
      billAdded: "बिल जोड़ा गया", billUpdated: "बिल अपडेट हुआ", billDeleted: "बिल हटाया गया",
      billPaid: "बिल चुकाया गया और खर्च के रूप में दर्ज हुआ", billUnpaid: "भुगतान वापस लिया गया",
      billReminder: "बिल अनुस्मारक सेट", billPaidFirst: "बिल बदलने से पहले भुगतान वापस लें",
      billPickAccount: "पहले चुनें कि कौन सा खाता यह बिल चुकाएगा",
      billUndoConfirm: "यह भुगतान वापस लें? खर्च का लेन-देन हटा दिया जाएगा।",
      recurringCreated: "{count} आवर्ती बिल बनाए गए",
      txNotif: "लेन-देन जोड़ा गया", budgetExceeded: "बजट पार", budgetExceededDesc: "आप अपने मासिक बजट से अधिक खर्च कर चुके हैं।",
      budgetSaved: "बजट सहेजा गया", invalidBudget: "मान्य बजट दर्ज करें (0 या अधिक)",
      langChanged: "भाषा बदल दी गई",
      csvExported: "CSV निर्यात हुआ", excelExported: "Excel फ़ाइल निर्यात हुई", jsonExported: "बैकअप फ़ाइल सहेजी गई",
      pdfReady: "प्रिंट डायलॉग में “PDF के रूप में सहेजें” चुनें", popupBlocked: "PDF निर्यात के लिए पॉपअप की अनुमति दें",
      restoreConfirm: "इस डिवाइस का सारा डेटा (और सिंक चालू हो तो क्लाउड खाते का भी) इस बैकअप से बदलें?",
      restored: "बैकअप पुनर्स्थापित", invalidBackup: "अमान्य बैकअप फ़ाइल",
      storageFull: "इस डिवाइस पर सहेजा नहीं जा सका (स्टोरेज भरा या अवरुद्ध)",
      deleteTxConfirm: "यह लेन-देन हटाएँ?",
      verifyNeedsLogin: "ईमेल सत्यापन के लिए साइन इन करें",
      verifyAlready: "आपका ईमेल पहले से सत्यापित है", verifyStill: "अभी सत्यापित नहीं। पहले ईमेल का लिंक खोलें।",
      verifyConfirmed: "ईमेल सत्यापित। धन्यवाद!",
      avatarBad: "कृपया एक छवि फ़ाइल चुनें", avatarTooBig: "छवि बहुत बड़ी है (अधिकतम 5 MB)",
      authBanner: "क्लाउड साइन-इन उपलब्ध नहीं: {reason} आप इस डिवाइस पर अतिथि मोड उपयोग कर सकते हैं।"
    },
    es: {
      brandSub: "Control del dinero, sereno y preciso.",
      signIn: "Iniciar sesión", createAccount: "Crear cuenta", email: "Correo", password: "Contraseña",
      rememberMe: "Recordarme", forgotPassword: "¿Olvidaste tu contraseña?", continue: "Continuar", or: "o",
      continueGoogle: "Continuar con Google", continueGuest: "Continuar como invitado (solo este dispositivo)",
      authWorking: "Espera…",
      errEnterEmail: "Primero escribe tu correo", errEnterPassword: "Escribe tu contraseña",
      errPasswordShort: "La contraseña debe tener al menos 6 caracteres",
      errUnavailable: "El inicio de sesión no está disponible: {reason}",
      verificationSent: "Correo de verificación enviado a {email}. Revisa tu bandeja y el spam.",
      verificationFailed: "Cuenta creada, pero no se pudo enviar el correo de verificación. Usa “Enviar correo de verificación” en Perfil.",
      resetSent: "Si existe una cuenta para {email}, se ha enviado un correo para restablecer la contraseña.",
      welcome: "Bienvenido, {name}",
      err_invalidCredential: "Correo o contraseña incorrectos.",
      err_emailInUse: "Ya existe una cuenta con este correo. Prueba a iniciar sesión.",
      err_weakPassword: "Contraseña demasiado débil. Usa al menos 6 caracteres.",
      err_invalidEmail: "Ese correo no parece válido.",
      err_tooMany: "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
      err_network: "Error de red. Revisa tu conexión e inténtalo de nuevo.",
      err_popupClosed: "Se canceló el inicio de sesión con Google.",
      err_popupBlocked: "Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes e inténtalo de nuevo.",
      err_notAllowed: "Este método de inicio de sesión no está activado en tu proyecto de Firebase.",
      err_domain: "Este dominio no está autorizado en Firebase (Authentication → Settings → Authorized domains).",
      err_unsupportedEnv: "El inicio con Google requiere servir la app por http(s), no abrirla como archivo.",
      err_requiresRecent: "Cierra sesión, vuelve a entrar e inténtalo otra vez.",
      err_disabled: "Esta cuenta ha sido deshabilitada.",
      err_generic: "Algo salió mal: {msg}",
      greetMorning: "Buenos días", greetAfternoon: "Buenas tardes", greetEvening: "Buenas noches", friend: "Amigo",
      totalBalance: "Saldo total", incomeMonth: "Ingresos · este mes", expenseMonth: "Gastos · este mes",
      monthlyBudget: "Presupuesto mensual", notSet: "Sin definir",
      budgetLeft: "{spent} de {budget} · quedan {left}", budgetOver: "{spent} de {budget} · excedido en {over}",
      daily: "Diario", calendar: "Calendario", today: "Hoy",
      noTxToday: "Sin transacciones hoy. Toca + para añadir una.", noTxDate: "Sin transacciones en esta fecha.",
      monthlyExpenses: "Gastos del mes", selectDate: "Elige una fecha",
      analytics: "Análisis", weekly: "Semanal", monthly: "Mensual", yearly: "Anual", custom: "Personalizado",
      allCategories: "Todas las categorías", categoryBreakdown: "Desglose por categoría", incomeVsExpense: "Ingresos vs gastos",
      spendingTrend: "Tendencia de gasto (6 meses)", rangeFrom: "Desde", rangeTo: "Hasta", net: "Neto", noData: "Sin datos",
      invalidRange: "La fecha “Desde” no puede ser posterior a “Hasta”",
      accounts: "Cuentas", totalAcross: "Total de todas las cuentas", transferBetween: "Transferir entre cuentas",
      noAccounts: "Aún no hay cuentas.", inLabel: "Entra", outLabel: "Sale",
      bills: "Facturas", all: "Todas", upcoming: "Próximas", overdue: "Vencidas", paid: "Pagadas",
      noBillsYet: "Aún no hay facturas. Añade tu primera factura recurrente.", noBills: "No hay facturas aquí.",
      markPaid: "Marcar pagada", undoPayment: "Deshacer pago", dueOn: "Vence {date}", monthlyTag: "Mensual",
      inbox: "Bandeja", markAllRead: "Marcar todo leído", caughtUp: "Estás al día.",
      settings: "Ajustes", preferences: "Preferencias", currency: "Moneda", language: "Idioma", theme: "Tema",
      themeDark: "Oscuro", themeLight: "Claro", themeSystem: "Sistema", notifications: "Notificaciones",
      save: "Guardar", backupData: "Copia y datos", cloudSync: "Sincronización en la nube", restoreBackup: "Restaurar desde archivo",
      backupJson: "Copia (JSON)", signOut: "Cerrar sesión",
      localNote: "Los datos de este dispositivo se guardan en tu navegador sin cifrar. Cualquiera con acceso a este perfil del navegador podría leerlos. No uses la app en un equipo compartido sin cerrar sesión y mantén privadas las copias. Las contraseñas nunca se guardan aquí.",
      syncOff: "Desactivada", syncGuest: "Inicia sesión para activarla", syncReady: "Sincronizado", syncing: "Sincronizando…",
      syncOffline: "Sin conexión – se reintentará", syncingData: "Sincronizando tus datos…",
      syncPullFailed: "No se pudo contactar con la nube. Trabajando sin conexión; los cambios se sincronizarán al volver.",
      syncOnToast: "Sincronización activada", syncOffToast: "Sincronización desactivada",
      syncGuestToast: "Inicia sesión con una cuenta para usar la nube",
      syncTooBig: "Tus datos son demasiado grandes para sincronizar. Exporta una copia y elimina elementos antiguos.",
      syncDenied: "Las reglas de seguridad de Firestore bloquearon la sincronización. Revisa las reglas en la consola de Firebase.",
      adoptGuestData: "Esta cuenta aún no tiene datos en la nube. ¿Subir a tu cuenta los datos de invitado de este dispositivo?",
      profile: "Perfil", displayName: "Nombre visible", yourName: "Tu nombre", saveChanges: "Guardar cambios",
      changePassword: "Cambiar contraseña", currentPassword: "Contraseña actual", newPassword: "Nueva contraseña",
      updatePassword: "Actualizar contraseña", emailVerified: "Correo verificado", emailNotVerified: "Correo sin verificar",
      sendVerification: "Enviar correo de verificación", checkVerified: "Ya lo verifiqué",
      guestUser: "Usuario invitado", guestEmail: "Invitado · solo en este dispositivo",
      navHome: "Inicio", navAnalytics: "Análisis", navAccounts: "Cuentas", navBills: "Facturas", navInbox: "Bandeja",
      addTransaction: "Añadir transacción", editTransaction: "Editar transacción", expense: "Gasto", income: "Ingreso",
      amount: "Importe", category: "Categoría", account: "Cuenta", date: "Fecha", time: "Hora",
      note: "Nota", optionalNote: "Nota opcional", cancel: "Cancelar",
      addAccount: "Añadir cuenta", editAccount: "Editar cuenta", accountName: "Nombre de la cuenta",
      accountNamePh: "p. ej. Ahorros", type: "Tipo", openingBalance: "Saldo inicial",
      typeCash: "Efectivo", typeBank: "Banco", typeUpi: "UPI", typeCard: "Tarjeta de crédito", typeWallet: "Monedero",
      transferMoney: "Transferir dinero", fromLabel: "Desde", toLabel: "Hasta", transfer: "Transferir",
      addBill: "Añadir factura", editBill: "Editar factura", billName: "Nombre de la factura", billNamePh: "p. ej. Electricidad",
      dueDate: "Fecha de vencimiento", repeatMonthly: "Repetir cada mes", payFrom: "Pagar desde la cuenta",
      search: "Buscar", searchPh: "Buscar nota, categoría o cuenta…", allTypes: "Todos los tipos",
      cat_food: "Comida", cat_shopping: "Compras", cat_bills: "Facturas", cat_transport: "Transporte",
      cat_entertainment: "Ocio", cat_medical: "Salud", cat_education: "Educación",
      cat_salary: "Salario", cat_investment: "Inversión", cat_other: "Otros",
      transferTitle: "Transferencia", delete: "Eliminar", edit: "Editar",
      txAdded: "Transacción añadida", txUpdated: "Transacción actualizada", txDeleted: "Transacción eliminada",
      invalidAmount: "Introduce un importe válido mayor que cero", invalidDate: "Introduce una fecha válida",
      addAccountFirst: "Añade primero una cuenta", chooseAccount: "Elige una cuenta",
      nameEmpty: "El nombre no puede estar vacío", profileUpdated: "Perfil actualizado",
      passwordUpdated: "Contraseña actualizada", fillPasswords: "Rellena ambas contraseñas",
      passwordSame: "La nueva contraseña debe ser distinta de la actual",
      noPasswordLogin: "Esta cuenta entra con Google, así que no tiene contraseña que cambiar.",
      guestNoPassword: "El modo invitado no tiene contraseña.",
      accountAdded: "Cuenta añadida", accountUpdated: "Cuenta actualizada", accountDeleted: "Cuenta eliminada",
      accDeleteLinked: "Esta cuenta tiene transacciones o transferencias. Elimínalas o muévelas primero.",
      accDeleteBills: "Esta cuenta la usan facturas pendientes o recurrentes. Cambia esas facturas primero.",
      accDeleteConfirm: "Esta cuenta tiene un saldo inicial de {amount} y ninguna transacción. Eliminarla quita ese importe de tu total. ¿Eliminar de todos modos?",
      needTwoAccounts: "Necesitas al menos dos cuentas para transferir",
      accKeepOne: "Conserva al menos una cuenta.",
      sameAccount: "Elige dos cuentas distintas",
      insufficient: "Saldo insuficiente en {name} ({balance} disponibles)",
      transferDone: "Transferencia completada", transferNotif: "{amount} movidos de {from} a {to}",
      transferDeleted: "Transferencia eliminada",
      billAdded: "Factura añadida", billUpdated: "Factura actualizada", billDeleted: "Factura eliminada",
      billPaid: "Factura pagada y registrada como gasto", billUnpaid: "Pago deshecho",
      billReminder: "Recordatorio de factura creado", billPaidFirst: "Deshaz el pago antes de editar esta factura",
      billPickAccount: "Elige primero la cuenta que paga esta factura",
      billUndoConfirm: "¿Deshacer este pago? Se eliminará la transacción de gasto.",
      recurringCreated: "{count} factura(s) recurrente(s) creada(s)",
      txNotif: "Transacción añadida", budgetExceeded: "Presupuesto superado", budgetExceededDesc: "Has superado tu presupuesto mensual.",
      budgetSaved: "Presupuesto guardado", invalidBudget: "Introduce un presupuesto válido (0 o más)",
      langChanged: "Idioma cambiado",
      csvExported: "CSV exportado", excelExported: "Archivo Excel exportado", jsonExported: "Copia de seguridad guardada",
      pdfReady: "Elige “Guardar como PDF” en el diálogo de impresión", popupBlocked: "Permite ventanas emergentes para exportar PDF",
      restoreConfirm: "¿Reemplazar TODOS los datos de este dispositivo (y de tu cuenta en la nube, si la sincronización está activa) con esta copia?",
      restored: "Copia restaurada", invalidBackup: "Archivo de copia no válido",
      storageFull: "No se pudo guardar en este dispositivo (almacenamiento lleno o bloqueado)",
      deleteTxConfirm: "¿Eliminar esta transacción?",
      verifyNeedsLogin: "Inicia sesión para gestionar la verificación del correo",
      verifyAlready: "Tu correo ya está verificado", verifyStill: "Aún sin verificar. Abre primero el enlace del correo.",
      verifyConfirmed: "Correo verificado. ¡Gracias!",
      avatarBad: "Elige un archivo de imagen", avatarTooBig: "La imagen es demasiado grande (máx. 5 MB)",
      authBanner: "El inicio de sesión en la nube no está disponible: {reason} Aún puedes usar el modo invitado en este dispositivo."
    },
    fr: {
      brandSub: "Une gestion d'argent sereine et précise.",
      signIn: "Se connecter", createAccount: "Créer un compte", email: "E-mail", password: "Mot de passe",
      rememberMe: "Se souvenir de moi", forgotPassword: "Mot de passe oublié ?", continue: "Continuer", or: "ou",
      continueGoogle: "Continuer avec Google", continueGuest: "Continuer en invité (cet appareil uniquement)",
      authWorking: "Veuillez patienter…",
      errEnterEmail: "Saisissez d'abord votre e-mail", errEnterPassword: "Saisissez votre mot de passe",
      errPasswordShort: "Le mot de passe doit contenir au moins 6 caractères",
      errUnavailable: "La connexion est indisponible : {reason}",
      verificationSent: "E-mail de vérification envoyé à {email}. Vérifiez votre boîte et vos spams.",
      verificationFailed: "Compte créé, mais l'e-mail de vérification n'a pas pu être envoyé. Utilisez « Envoyer l'e-mail de vérification » dans Profil.",
      resetSent: "Si un compte existe pour {email}, un e-mail de réinitialisation a été envoyé.",
      welcome: "Bienvenue, {name}",
      err_invalidCredential: "E-mail ou mot de passe incorrect.",
      err_emailInUse: "Un compte existe déjà avec cet e-mail. Essayez de vous connecter.",
      err_weakPassword: "Mot de passe trop faible. Utilisez au moins 6 caractères.",
      err_invalidEmail: "Cette adresse e-mail semble invalide.",
      err_tooMany: "Trop de tentatives. Patientez un instant puis réessayez.",
      err_network: "Erreur réseau. Vérifiez votre connexion et réessayez.",
      err_popupClosed: "Connexion Google annulée.",
      err_popupBlocked: "Votre navigateur a bloqué la fenêtre Google. Autorisez les pop-ups et réessayez.",
      err_notAllowed: "Cette méthode de connexion n'est pas activée dans votre projet Firebase.",
      err_domain: "Ce domaine n'est pas autorisé dans Firebase (Authentication → Settings → Authorized domains).",
      err_unsupportedEnv: "La connexion Google nécessite de servir l'app en http(s), pas en fichier local.",
      err_requiresRecent: "Déconnectez-vous, reconnectez-vous, puis réessayez.",
      err_disabled: "Ce compte a été désactivé.",
      err_generic: "Une erreur est survenue : {msg}",
      greetMorning: "Bonjour", greetAfternoon: "Bon après-midi", greetEvening: "Bonsoir", friend: "Ami",
      totalBalance: "Solde total", incomeMonth: "Revenus · ce mois", expenseMonth: "Dépenses · ce mois",
      monthlyBudget: "Budget mensuel", notSet: "Non défini",
      budgetLeft: "{spent} sur {budget} · {left} restant", budgetOver: "{spent} sur {budget} · dépassé de {over}",
      daily: "Jour", calendar: "Calendrier", today: "Aujourd'hui",
      noTxToday: "Aucune transaction aujourd'hui. Touchez + pour en ajouter.", noTxDate: "Aucune transaction à cette date.",
      monthlyExpenses: "Dépenses du mois", selectDate: "Choisissez une date",
      analytics: "Analyses", weekly: "Hebdo", monthly: "Mensuel", yearly: "Annuel", custom: "Personnalisé",
      allCategories: "Toutes les catégories", categoryBreakdown: "Répartition par catégorie", incomeVsExpense: "Revenus vs dépenses",
      spendingTrend: "Tendance des dépenses (6 mois)", rangeFrom: "Du", rangeTo: "Au", net: "Net", noData: "Aucune donnée",
      invalidRange: "La date « Du » ne peut pas être après « Au »",
      accounts: "Comptes", totalAcross: "Total de tous les comptes", transferBetween: "Virement entre comptes",
      noAccounts: "Aucun compte pour l'instant.", inLabel: "Entrées", outLabel: "Sorties",
      bills: "Factures", all: "Toutes", upcoming: "À venir", overdue: "En retard", paid: "Payées",
      noBillsYet: "Aucune facture. Ajoutez votre première facture récurrente.", noBills: "Aucune facture ici.",
      markPaid: "Marquer payée", undoPayment: "Annuler le paiement", dueOn: "Échéance {date}", monthlyTag: "Mensuelle",
      inbox: "Boîte", markAllRead: "Tout marquer lu", caughtUp: "Vous êtes à jour.",
      settings: "Réglages", preferences: "Préférences", currency: "Devise", language: "Langue", theme: "Thème",
      themeDark: "Sombre", themeLight: "Clair", themeSystem: "Système", notifications: "Notifications",
      save: "Enregistrer", backupData: "Sauvegarde et données", cloudSync: "Synchronisation cloud", restoreBackup: "Restaurer depuis un fichier",
      backupJson: "Sauvegarde (JSON)", signOut: "Se déconnecter",
      localNote: "Les données de cet appareil sont stockées dans votre navigateur sans chiffrement. Toute personne ayant accès à ce profil de navigateur pourrait les lire. N'utilisez pas l'app sur un ordinateur partagé sans vous déconnecter et gardez vos sauvegardes privées. Les mots de passe ne sont jamais stockés ici.",
      syncOff: "Désactivée", syncGuest: "Connectez-vous pour l'activer", syncReady: "Synchronisé", syncing: "Synchronisation…",
      syncOffline: "Hors ligne – nouvel essai plus tard", syncingData: "Synchronisation de vos données…",
      syncPullFailed: "Impossible de joindre le cloud. Mode hors ligne ; les modifications seront synchronisées au retour de la connexion.",
      syncOnToast: "Synchronisation activée", syncOffToast: "Synchronisation désactivée",
      syncGuestToast: "Connectez-vous avec un compte pour utiliser le cloud",
      syncTooBig: "Vos données sont trop volumineuses pour être synchronisées. Exportez une sauvegarde et supprimez d'anciens éléments.",
      syncDenied: "Les règles de sécurité Firestore ont bloqué la synchronisation. Vérifiez les règles dans la console Firebase.",
      adoptGuestData: "Ce compte n'a pas encore de données cloud. Envoyer vers votre compte les données invité de cet appareil ?",
      profile: "Profil", displayName: "Nom affiché", yourName: "Votre nom", saveChanges: "Enregistrer",
      changePassword: "Changer le mot de passe", currentPassword: "Mot de passe actuel", newPassword: "Nouveau mot de passe",
      updatePassword: "Mettre à jour", emailVerified: "E-mail vérifié", emailNotVerified: "E-mail non vérifié",
      sendVerification: "Envoyer l'e-mail de vérification", checkVerified: "J'ai vérifié",
      guestUser: "Utilisateur invité", guestEmail: "Invité · uniquement sur cet appareil",
      navHome: "Accueil", navAnalytics: "Analyses", navAccounts: "Comptes", navBills: "Factures", navInbox: "Boîte",
      addTransaction: "Ajouter une transaction", editTransaction: "Modifier la transaction", expense: "Dépense", income: "Revenu",
      amount: "Montant", category: "Catégorie", account: "Compte", date: "Date", time: "Heure",
      note: "Note", optionalNote: "Note facultative", cancel: "Annuler",
      addAccount: "Ajouter un compte", editAccount: "Modifier le compte", accountName: "Nom du compte",
      accountNamePh: "ex. Livret", type: "Type", openingBalance: "Solde initial",
      typeCash: "Espèces", typeBank: "Banque", typeUpi: "UPI", typeCard: "Carte de crédit", typeWallet: "Portefeuille",
      transferMoney: "Virer de l'argent", fromLabel: "De", toLabel: "Vers", transfer: "Virer",
      addBill: "Ajouter une facture", editBill: "Modifier la facture", billName: "Nom de la facture", billNamePh: "ex. Électricité",
      dueDate: "Date d'échéance", repeatMonthly: "Répéter chaque mois", payFrom: "Payer depuis le compte",
      search: "Rechercher", searchPh: "Rechercher note, catégorie ou compte…", allTypes: "Tous les types",
      cat_food: "Alimentation", cat_shopping: "Achats", cat_bills: "Factures", cat_transport: "Transport",
      cat_entertainment: "Loisirs", cat_medical: "Santé", cat_education: "Éducation",
      cat_salary: "Salaire", cat_investment: "Investissement", cat_other: "Autre",
      transferTitle: "Virement", delete: "Supprimer", edit: "Modifier",
      txAdded: "Transaction ajoutée", txUpdated: "Transaction modifiée", txDeleted: "Transaction supprimée",
      invalidAmount: "Saisissez un montant valide supérieur à zéro", invalidDate: "Saisissez une date valide",
      addAccountFirst: "Ajoutez d'abord un compte", chooseAccount: "Choisissez un compte",
      nameEmpty: "Le nom ne peut pas être vide", profileUpdated: "Profil mis à jour",
      passwordUpdated: "Mot de passe mis à jour", fillPasswords: "Remplissez les deux mots de passe",
      passwordSame: "Le nouveau mot de passe doit être différent de l'actuel",
      noPasswordLogin: "Ce compte se connecte avec Google : il n'a pas de mot de passe à changer.",
      guestNoPassword: "Le mode invité n'a pas de mot de passe.",
      accountAdded: "Compte ajouté", accountUpdated: "Compte modifié", accountDeleted: "Compte supprimé",
      accDeleteLinked: "Ce compte a des transactions ou virements. Supprimez-les ou déplacez-les d'abord.",
      accDeleteBills: "Ce compte est utilisé par des factures impayées ou récurrentes. Modifiez-les d'abord.",
      accDeleteConfirm: "Ce compte a un solde initial de {amount} et aucune transaction. Le supprimer retire ce montant de votre total. Supprimer quand même ?",
      needTwoAccounts: "Il faut au moins deux comptes pour virer de l'argent",
      accKeepOne: "Gardez au moins un compte.",
      sameAccount: "Choisissez deux comptes différents",
      insufficient: "Solde insuffisant sur {name} ({balance} disponibles)",
      transferDone: "Virement effectué", transferNotif: "{amount} déplacés de {from} vers {to}",
      transferDeleted: "Virement supprimé",
      billAdded: "Facture ajoutée", billUpdated: "Facture modifiée", billDeleted: "Facture supprimée",
      billPaid: "Facture payée et enregistrée comme dépense", billUnpaid: "Paiement annulé",
      billReminder: "Rappel de facture créé", billPaidFirst: "Annulez le paiement avant de modifier cette facture",
      billPickAccount: "Choisissez d'abord le compte qui paie cette facture",
      billUndoConfirm: "Annuler ce paiement ? La transaction de dépense sera supprimée.",
      recurringCreated: "{count} facture(s) récurrente(s) créée(s)",
      txNotif: "Transaction ajoutée", budgetExceeded: "Budget dépassé", budgetExceededDesc: "Vous avez dépassé votre budget mensuel.",
      budgetSaved: "Budget enregistré", invalidBudget: "Saisissez un budget valide (0 ou plus)",
      langChanged: "Langue modifiée",
      csvExported: "CSV exporté", excelExported: "Fichier Excel exporté", jsonExported: "Sauvegarde enregistrée",
      pdfReady: "Choisissez « Enregistrer en PDF » dans la fenêtre d'impression", popupBlocked: "Autorisez les pop-ups pour exporter en PDF",
      restoreConfirm: "Remplacer TOUTES les données de cet appareil (et de votre compte cloud si la synchronisation est active) par cette sauvegarde ?",
      restored: "Sauvegarde restaurée", invalidBackup: "Fichier de sauvegarde invalide",
      storageFull: "Enregistrement impossible sur cet appareil (stockage plein ou bloqué)",
      deleteTxConfirm: "Supprimer cette transaction ?",
      verifyNeedsLogin: "Connectez-vous pour gérer la vérification de l'e-mail",
      verifyAlready: "Votre e-mail est déjà vérifié", verifyStill: "Pas encore vérifié. Ouvrez d'abord le lien de l'e-mail.",
      verifyConfirmed: "E-mail vérifié. Merci !",
      avatarBad: "Choisissez un fichier image", avatarTooBig: "Image trop volumineuse (5 Mo max)",
      authBanner: "La connexion cloud est indisponible : {reason} Vous pouvez utiliser le mode invité sur cet appareil."
    }
  };

  /* ---------------------------------------------------------
     Small helpers
  --------------------------------------------------------- */
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ESC_MAP[c]);
  }

  let lang = "en";
  function tr(key, vars) {
    const dict = I18N[lang] || I18N.en;
    let s = dict[key];
    if (s === undefined) s = I18N.en[key];
    if (s === undefined) return key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : ""));
    return s;
  }

  /* ---- Money: everything is summed in integer paise to avoid float drift ---- */
  const cents = (n) => Math.round((Number(n) || 0) * 100);
  const fromCents = (c) => c / 100;
  function parseAmount(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }

  const nfCache = {};
  function fmtMoney(n) {
    const val = Number(n) || 0;
    if (!nfCache[lang]) {
      nfCache[lang] = new Intl.NumberFormat(LOCALES[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return (val < 0 ? "-" : "") + state.settings.currency + nfCache[lang].format(Math.abs(val));
  }
  const fmtCents = (c) => fmtMoney(fromCents(c));

  /* ---- Dates: all "today"/"now" logic uses Asia/Kolkata, dates are plain YYYY-MM-DD strings ---- */
  const istFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  function istParts(d) {
    const o = {};
    istFormatter.formatToParts(d || new Date()).forEach((p) => { o[p.type] = p.value; });
    return o;
  }
  function todayISO() { const p = istParts(); return `${p.year}-${p.month}-${p.day}`; }
  function nowTime() { const p = istParts(); return `${p.hour === "24" ? "00" : p.hour}:${p.minute}`; }
  function istHour() { return parseInt(istParts().hour, 10) % 24; }

  function isoToUTC(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function utcToISO(dt) { return dt.toISOString().slice(0, 10); }
  function isValidISO(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && utcToISO(isoToUTC(s)) === s; }
  function addDays(iso, n) { const d = isoToUTC(iso); d.setUTCDate(d.getUTCDate() + n); return utcToISO(d); }
  const monthKey = (iso) => iso.slice(0, 7);
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); } // m is 1-based
  function clampDate(y, m, day) { return `${y}-${pad(m)}-${pad(Math.min(day, daysInMonth(y, m)))}`; }
  function addMonthsKey(key, n) {
    const [y, m] = key.split("-").map(Number);
    const idx = y * 12 + (m - 1) + n;
    return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
  }
  function fmtDate(iso) {
    if (!isValidISO(iso)) return "";
    return isoToUTC(iso).toLocaleDateString(LOCALES[lang], { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  }
  function fmtMonthLabel(key, opts) {
    return isoToUTC(key + "-01").toLocaleDateString(LOCALES[lang], Object.assign({ timeZone: "UTC", month: "long", year: "numeric" }, opts || {}));
  }

  /* ---------------------------------------------------------
     State
  --------------------------------------------------------- */
  function defaultState() {
    return {
      schema: SCHEMA,
      // updatedAt: last local change. cloudBase: the cloud copy's updatedAt this device last synced with.
      meta: { updatedAt: 0, cloudBase: 0 },
      profile: { name: "", avatar: null },
      settings: {
        theme: "dark", currency: "₹", language: "en", notifications: true,
        budget: 0, budgetWarnedMonth: ""
      },
      // Fixed ids so two devices that both start from the defaults never create duplicate accounts.
      accounts: [
        { id: "acc-cash", name: "Cash", type: "cash", openingBalance: 0 }
      ],
      transactions: [],
      transfers: [],
      bills: [],
      recurring: [],
      notifications: []
    };
  }

  const str = (v, max) => String(v == null ? "" : v).slice(0, max || 200);
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

  // Validates / migrates any state object (local, cloud, backup, legacy v1). Never trusts its input.
  function normalizeState(raw) {
    const s = defaultState();
    if (!isObj(raw)) return s;

    s.meta.updatedAt = Number(raw.meta && raw.meta.updatedAt) || 0;
    s.meta.cloudBase = Number(raw.meta && raw.meta.cloudBase) || 0;

    if (isObj(raw.profile)) {
      s.profile.name = str(raw.profile.name, 60);
      const av = raw.profile.avatar;
      s.profile.avatar = typeof av === "string" && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(av) && av.length < 200000 ? av : null;
    } else if (isObj(raw.auth)) { // legacy v1
      s.profile.name = str(raw.auth.name, 60);
    }

    const rs = isObj(raw.settings) ? raw.settings : {};
    if (THEMES.includes(rs.theme)) s.settings.theme = rs.theme;
    if (CURRENCIES.includes(rs.currency)) s.settings.currency = rs.currency;
    if (LOCALES[rs.language]) s.settings.language = rs.language;
    if (typeof rs.notifications === "boolean") s.settings.notifications = rs.notifications;
    const b = parseAmount(rs.budget);
    s.settings.budget = Number.isFinite(b) && b > 0 ? b : 0;
    s.settings.budgetWarnedMonth = /^\d{4}-\d{2}$/.test(rs.budgetWarnedMonth || "") ? rs.budgetWarnedMonth : "";

    const isLegacy = raw.schema !== SCHEMA;

    if (Array.isArray(raw.accounts)) {
      s.accounts = raw.accounts.filter(isObj).map((a) => ({
        id: str(a.id, 40) || uid(),
        name: str(a.name, 60) || "Account",
        type: ACCOUNT_ICONS[a.type] ? a.type : "bank",
        openingBalance: isLegacy
          ? (Number.isFinite(Number(a.balance)) ? Number(a.balance) : 0)   // fixed below
          : (Number.isFinite(parseAmount(a.openingBalance)) ? parseAmount(a.openingBalance) : 0)
      }));
    }

    s.transactions = (Array.isArray(raw.transactions) ? raw.transactions : []).filter(isObj).map((x) => ({
      id: str(x.id, 40) || uid(),
      type: x.type === "income" ? "income" : "expense",
      amount: parseAmount(x.amount),
      category: CATEGORY_IDS.includes(x.category) ? x.category : "other",
      accountId: str(x.accountId, 40),
      date: isValidISO(x.date) ? x.date : "",
      time: /^\d{2}:\d{2}$/.test(x.time || "") ? x.time : "00:00",
      note: str(x.note, 200),
      billId: str(x.billId, 40)
    })).filter((x) => Number.isFinite(x.amount) && x.amount > 0 && x.date);

    if (isLegacy) {
      // v1 stored the CURRENT balance (already including transactions). Convert back to an opening balance.
      const net = {};
      s.transactions.forEach((x) => { net[x.accountId] = (net[x.accountId] || 0) + (x.type === "income" ? 1 : -1) * cents(x.amount); });
      s.accounts.forEach((a) => { a.openingBalance = fromCents(cents(a.openingBalance) - (net[a.id] || 0)); });
    }

    // Referential integrity: there is always at least one account and no transaction points at a missing one
    // (otherwise its amount would silently vanish from every balance).
    if (!s.accounts.length) s.accounts.push({ id: "acc-cash", name: "Cash", type: "cash", openingBalance: 0 });
    const knownAcc = new Set(s.accounts.map((a) => a.id));
    s.transactions.forEach((x) => { if (!knownAcc.has(x.accountId)) x.accountId = s.accounts[0].id; });

    s.transfers = (Array.isArray(raw.transfers) ? raw.transfers : []).filter(isObj).map((x) => ({
      id: str(x.id, 40) || uid(),
      fromId: str(x.fromId, 40), toId: str(x.toId, 40),
      amount: parseAmount(x.amount),
      date: isValidISO(x.date) ? x.date : "",
      time: /^\d{2}:\d{2}$/.test(x.time || "") ? x.time : "00:00"
    })).filter((x) => Number.isFinite(x.amount) && x.amount > 0 && x.date && x.fromId && x.toId);

    s.recurring = (Array.isArray(raw.recurring) ? raw.recurring : []).filter(isObj).map((r) => ({
      id: str(r.id, 40) || uid(),
      name: str(r.name, 80), amount: parseAmount(r.amount), accountId: str(r.accountId, 40),
      anchorDay: Math.min(31, Math.max(1, parseInt(r.anchorDay, 10) || 1)),
      active: r.active !== false,
      generatedThrough: /^\d{4}-\d{2}$/.test(r.generatedThrough || "") ? r.generatedThrough : todayISO().slice(0, 7)
    })).filter((r) => r.name && Number.isFinite(r.amount) && r.amount > 0);

    s.bills = (Array.isArray(raw.bills) ? raw.bills : []).filter(isObj).map((x) => ({
      id: str(x.id, 40) || uid(),
      name: str(x.name, 80),
      amount: parseAmount(x.amount),
      dueDate: isValidISO(x.dueDate) ? x.dueDate : "",
      repeat: !!x.repeat,
      accountId: str(x.accountId, 40),
      paid: !!x.paid,
      paidTxId: str(x.paidTxId, 40),
      seriesId: str(x.seriesId, 40)
    })).filter((x) => x.name && Number.isFinite(x.amount) && x.amount > 0 && x.dueDate);

    // Legacy "repeat" bills had no series -> give each one a real recurring series.
    s.bills.forEach((bill) => {
      if (bill.repeat && !bill.seriesId) {
        const series = {
          id: uid(), name: bill.name, amount: bill.amount, accountId: bill.accountId,
          anchorDay: parseInt(bill.dueDate.slice(8, 10), 10), active: true, generatedThrough: monthKey(bill.dueDate)
        };
        s.recurring.push(series);
        bill.seriesId = series.id;
      }
    });
    // A paid bill must point at a real transaction; otherwise it counts as unpaid (prevents ghost "paid" flags).
    s.bills.forEach((bill) => {
      if (bill.paid) {
        const linked = s.transactions.find((x) => x.billId === bill.id);
        if (linked) bill.paidTxId = linked.id;
      }
    });

    s.notifications = (Array.isArray(raw.notifications) ? raw.notifications : []).filter(isObj).slice(0, 60).map((n) => ({
      id: str(n.id, 40) || uid(),
      title: str(n.title, 120), desc: str(n.desc, 240),
      icon: /^fa-[a-z0-9-]+$/.test(n.icon || "") ? n.icon : "fa-circle-info",
      time: isNaN(Date.parse(n.time)) ? new Date().toISOString() : n.time,
      read: !!n.read
    }));

    return s;
  }

  function hasUserData(s) {
    return s.transactions.length > 0 || s.transfers.length > 0 || s.bills.length > 0 ||
      s.accounts.length !== 2 || s.accounts.some((a) => a.openingBalance !== 0);
  }

  /* ---- Device-level UI prefs (not synced; contains no financial data) ---- */
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return {
        theme: THEMES.includes(p.theme) ? p.theme : "dark",
        language: LOCALES[p.language] ? p.language : "en",
        cloudSync: p.cloudSync !== false
      };
    } catch (e) { return { theme: "dark", language: "en", cloudSync: true }; }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
  }

  /* ---- Session (in memory only; Firebase keeps the real auth session) ---- */
  let session = { mode: "none", uid: null, email: "", emailVerified: false, displayName: "", photoURL: "" };
  let prefs = loadPrefs();
  let state = defaultState();
  let appEntered = false;

  const storageKey = () => KEY_PREFIX + (session.uid || "guest");

  function readLocal(uidKey) {
    try {
      const raw = localStorage.getItem(KEY_PREFIX + uidKey);
      if (raw) return normalizeState(JSON.parse(raw));
      if (uidKey === "guest") {
        const legacy = localStorage.getItem(LEGACY_KEY); // migrate the old single-bucket data once
        if (legacy) return normalizeState(JSON.parse(legacy));
      }
    } catch (e) { console.warn("Could not read local data:", e); }
    return null;
  }

  function persistLocal() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(state));
      return true;
    } catch (e) {
      toast(tr("storageFull"), true);
      return false;
    }
  }

  function saveState() {
    state.meta.updatedAt = Date.now();
    persistLocal();
    scheduleCloudPush();
  }

  /* ---------------------------------------------------------
     Toast (text only — never innerHTML)
  --------------------------------------------------------- */
  function toast(message, isError) {
    const host = $("toastHost");
    const el = document.createElement("div");
    el.className = "toast" + (isError ? " error" : "");
    const icon = document.createElement("i");
    icon.className = "fa-solid " + (isError ? "fa-circle-exclamation" : "fa-circle-check");
    const span = document.createElement("span");
    span.textContent = message;
    el.appendChild(icon);
    el.appendChild(span);
    host.appendChild(el);
    setTimeout(() => {
      el.style.transition = "opacity .3s ease";
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 300);
    }, isError ? 4200 : 2400);
  }

  /* ---------------------------------------------------------
     i18n application
  --------------------------------------------------------- */
  function applyI18n() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = tr(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => { el.placeholder = tr(el.dataset.i18nPlaceholder); });
    document.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", tr(el.dataset.i18nAria)); });
    $("submitAuthBtn").textContent = authMode === "signin" ? tr("continue") : tr("createAccount");
  }

  /* ---------------------------------------------------------
     Notifications
  --------------------------------------------------------- */
  function pushNotification(title, desc, icon) {
    if (!state.settings.notifications) return;
    state.notifications.unshift({
      id: uid(), title, desc, icon: icon || "fa-circle-info",
      time: new Date().toISOString(), read: false
    });
    state.notifications = state.notifications.slice(0, 60);
    saveState();
    renderInbox();
  }

  /* ---------------------------------------------------------
     Lookups & derived values
  --------------------------------------------------------- */
  const categoryById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
  const categoryLabel = (id) => tr("cat_" + categoryById(id).id);
  const accountById = (id) => state.accounts.find((a) => a.id === id);

  // Map accountId -> balance in paise. The ONLY place balances are computed.
  function computeBalances() {
    const m = new Map();
    state.accounts.forEach((a) => m.set(a.id, cents(a.openingBalance)));
    state.transactions.forEach((x) => {
      if (m.has(x.accountId)) m.set(x.accountId, m.get(x.accountId) + (x.type === "income" ? 1 : -1) * cents(x.amount));
    });
    state.transfers.forEach((x) => {
      if (m.has(x.fromId)) m.set(x.fromId, m.get(x.fromId) - cents(x.amount));
      if (m.has(x.toId)) m.set(x.toId, m.get(x.toId) + cents(x.amount));
    });
    return m;
  }

  function monthStats(key) {
    let inc = 0, exp = 0;
    state.transactions.forEach((x) => {
      if (x.date.slice(0, 7) !== key) return;
      if (x.type === "income") inc += cents(x.amount); else exp += cents(x.amount);
    });
    return { inc, exp };
  }

  /* ---------------------------------------------------------
     Cloud sync
  --------------------------------------------------------- */
  let cloudReady = false;   // true after a successful initial pull for this user
  let pushTimer = null;
  let pushing = false;
  let pushDirty = false;
  let syncState = "off";

  const syncEnabled = () => session.mode === "user" && LedgerFirebase.isEnabled && prefs.cloudSync;
  const canPush = () => syncEnabled() && cloudReady;

  function setSync(status) {
    syncState = status;
    const map = { off: "syncOff", guest: "syncGuest", ready: "syncReady", syncing: "syncing", offline: "syncOffline" };
    const el = $("syncStatus");
    if (el) { el.textContent = tr(map[status] || "syncOff"); el.dataset.state = status; }
  }

  function refreshSyncLabel() {
    if (session.mode !== "user") setSync("guest");
    else if (!prefs.cloudSync) setSync("off");
    else if (!cloudReady) setSync(syncState === "syncing" ? "syncing" : "offline");
    else setSync(syncState === "syncing" ? "syncing" : "ready");
  }

  function scheduleCloudPush() {
    if (!canPush()) return;
    pushDirty = true;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(doPush, 1200);
  }

  // True when this device has changes the cloud has not seen yet.
  const hasUnsyncedChanges = () => state.meta.updatedAt > state.meta.cloudBase;

  // Never lose data on a conflict: start from the cloud copy and add everything only this device has.
  function mergeStates(local, cloud) {
    const out = JSON.parse(JSON.stringify(cloud));
    ["accounts", "transactions", "transfers", "bills", "recurring"].forEach((key) => {
      const have = new Set(out[key].map((x) => x.id));
      local[key].forEach((x) => { if (!have.has(x.id)) out[key].push(JSON.parse(JSON.stringify(x))); });
    });
    // One bill can only be paid once, even if both devices paid it while apart.
    const seenBill = new Set();
    out.transactions = out.transactions.filter((x) => {
      if (!x.billId) return true;
      if (seenBill.has(x.billId)) return false;
      seenBill.add(x.billId);
      return true;
    });
    const haveN = new Set(out.notifications.map((n) => n.id));
    local.notifications.forEach((n) => { if (!haveN.has(n.id)) out.notifications.push(n); });
    out.notifications.sort((a, b) => b.time.localeCompare(a.time));
    if (local.meta.updatedAt > cloud.meta.updatedAt) {
      out.settings = Object.assign({}, local.settings);
      out.profile = Object.assign({}, local.profile);
    }
    out.meta.updatedAt = Date.now();
    return normalizeState(out);
  }

  // Safety net: the pre-merge copy of this device's data is kept (unencrypted, like all local data).
  function keepConflictBackup() {
    try { localStorage.setItem("ledger_conflict_backup:" + session.uid, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function adoptCloud(cloud) {
    state = cloud;
    state.meta.cloudBase = cloud.meta.updatedAt;
    if (!state.profile.name) state.profile.name = defaultDisplayName();
    persistLocal();
    cloudReady = true;
    afterStateReplaced();
    setSync("ready");
  }

  async function doPush() {
    if (!canPush() || pushing) return;
    const payload = JSON.parse(JSON.stringify(state));
    payload.meta = { updatedAt: state.meta.updatedAt }; // cloudBase is device-specific, never uploaded
    if (JSON.stringify(payload).length > MAX_CLOUD_BYTES) {
      setSync("offline");
      toast(tr("syncTooBig"), true);
      return;
    }
    pushing = true;
    pushDirty = false;
    setSync("syncing");
    const uidAtStart = session.uid;
    const res = await LedgerFirebase.pushState(uidAtStart, payload, state.meta.cloudBase);
    pushing = false;
    if (session.uid !== uidAtStart) return;

    if (res.ok) {
      state.meta.cloudBase = payload.meta.updatedAt;
      persistLocal();
    } else if (res.conflict) {
      // Another device wrote to the cloud since this device last synced: merge, never overwrite.
      keepConflictBackup();
      if (res.data) {
        const cloud = normalizeState(res.data);
        state = mergeStates(state, cloud);
        state.meta.cloudBase = cloud.meta.updatedAt;
      } else {
        state.meta.cloudBase = 0; // the cloud copy disappeared; recreate it
      }
      persistLocal();
      afterStateReplaced();
      pushDirty = true;
    } else {
      pushDirty = true;
      setSync("offline");
      if (res.error && res.error.code === "permission-denied") toast(tr("syncDenied"), true);
      return;
    }
    if (pushDirty) scheduleCloudPush(); else setSync("ready");
  }

  async function flushPush() {
    clearTimeout(pushTimer);
    if (pushDirty && canPush()) {
      await Promise.race([doPush(), new Promise((r) => setTimeout(r, 4000))]);
    }
  }

  function setSyncOverlay(on) { $("syncOverlay").classList.toggle("hidden", !on); }

  // Pull first, then decide. Nothing is pushed until this has succeeded once.
  //  - cloud unchanged since last sync  -> keep local (push if it has new edits)
  //  - cloud changed, nothing new here  -> adopt the cloud copy (this is how another device restores data)
  //  - both changed                     -> merge (cloud + anything only this device has)
  async function initialSync(quiet) {
    if (!syncEnabled()) { cloudReady = false; refreshSyncLabel(); return; }
    const uidAtStart = session.uid;
    if (!quiet) { setSync("syncing"); setSyncOverlay(true); }
    let res;
    try {
      res = await Promise.race([
        LedgerFirebase.pullState(uidAtStart),
        new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: new Error("timeout") }), 9000))
      ]);
    } finally {
      if (!quiet) setSyncOverlay(false);
    }
    if (session.uid !== uidAtStart) return;

    if (!res.ok) {
      if (!quiet || !cloudReady) {
        cloudReady = false;
        setSync("offline");
        if (!quiet) toast(res.error && res.error.code === "permission-denied" ? tr("syncDenied") : tr("syncPullFailed"), true);
      }
      return;
    }

    if (res.data) {
      const cloud = normalizeState(res.data);
      if (cloud.meta.updatedAt === state.meta.cloudBase) {
        cloudReady = true;
        if (hasUnsyncedChanges()) scheduleCloudPush(); else setSync("ready");
        return;
      }
      if (!hasUnsyncedChanges()) { adoptCloud(cloud); return; }
      keepConflictBackup();
      state = mergeStates(state, cloud);
      state.meta.cloudBase = cloud.meta.updatedAt;
      persistLocal();
      cloudReady = true;
      afterStateReplaced();
      scheduleCloudPush();
      return;
    }

    // No cloud document yet.
    if (!hasUserData(state)) {
      const guest = readLocal("guest");
      if (guest && hasUserData(guest) && confirm(tr("adoptGuestData"))) {
        state = guest;
        state.profile.name = state.profile.name || defaultDisplayName();
        persistLocal();
        afterStateReplaced();
      }
    }
    state.meta.cloudBase = 0;
    cloudReady = true;
    state.meta.updatedAt = Math.max(state.meta.updatedAt, Date.now());
    persistLocal();
    scheduleCloudPush();
  }

  function afterStateReplaced() {
    setLanguage(state.settings.language, true);
    applyTheme(state.settings.theme);
    generateRecurring();
    renderGreeting();
    renderProfile();
    renderAll();
  }

  // Retry quietly if the first pull failed (offline) or a push failed.
  function retrySync() {
    if (!syncEnabled()) return;
    if (!cloudReady) initialSync(true);
    else if (pushDirty) scheduleCloudPush();
  }
  window.addEventListener("online", retrySync);
  setInterval(retrySync, 60000);

  // Coming back to the tab: pick up changes another device made (quietly, only if nothing is pending here).
  let lastVisibleSync = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !syncEnabled() || !cloudReady || pushing || pushDirty) return;
    if (Date.now() - lastVisibleSync < 30000) return;
    lastVisibleSync = Date.now();
    initialSync(true);
  });

  /* ---------------------------------------------------------
     Navigation
  --------------------------------------------------------- */
  const pageIds = ["home", "analytics", "accounts", "bills", "inbox", "settings", "profile"];

  function goToPage(name) {
    pageIds.forEach((p) => $(`page-${p}`).classList.toggle("active", p === name));
    document.querySelectorAll(".nav-btn[data-page]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.page === name);
    });
    if (name === "analytics") renderAnalytics();
    if (name === "accounts") renderAccounts();
    if (name === "bills") renderBills();
    if (name === "inbox") renderInbox();
    window.scrollTo(0, 0);
  }

  /* ---------------------------------------------------------
     Theme & language
  --------------------------------------------------------- */
  const systemDarkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  function applyTheme(theme) {
    let effective = theme;
    if (theme === "system") effective = systemDarkQuery && systemDarkQuery.matches ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", effective);
    const icon = document.querySelector("#themeToggleBtn i");
    if (icon) icon.className = effective === "dark" ? "fa-solid fa-moon" : "fa-solid fa-sun";
    if ($("page-analytics").classList.contains("active")) renderAnalytics();
  }
  if (systemDarkQuery && systemDarkQuery.addEventListener) {
    systemDarkQuery.addEventListener("change", () => {
      if ((appEntered ? state.settings.theme : prefs.theme) === "system") applyTheme("system");
    });
  }

  function setTheme(theme) {
    state.settings.theme = theme;
    prefs.theme = theme;
    savePrefs();
    $("themeSelect").value = theme;
    applyTheme(theme);
    if (appEntered) saveState();
  }

  function setLanguage(l, silent) {
    if (!LOCALES[l]) l = "en";
    lang = l;
    state.settings.language = l;
    prefs.language = l;
    savePrefs();
    applyI18n();
    populateStaticSelects();
    if (appEntered) {
      renderGreeting();
      renderProfile();
      renderAll();
      if ($("page-analytics").classList.contains("active")) renderAnalytics();
    }
    refreshSyncLabel();
    renderAuthBanner();
    if (!silent) { if (appEntered) saveState(); toast(tr("langChanged")); }
  }

  /* ---------------------------------------------------------
     AUTH UI
  --------------------------------------------------------- */
  const loginScreen = $("loginScreen");
  const appRoot = $("app");
  let authMode = "signin";
  let pendingWelcome = false;

  function authErrorMessage(err) {
    const code = (err && err.code) || "";
    const map = {
      "auth/invalid-credential": "err_invalidCredential", "auth/wrong-password": "err_invalidCredential",
      "auth/user-not-found": "err_invalidCredential", "auth/invalid-login-credentials": "err_invalidCredential",
      "auth/email-already-in-use": "err_emailInUse", "auth/weak-password": "err_weakPassword",
      "auth/invalid-email": "err_invalidEmail", "auth/too-many-requests": "err_tooMany",
      "auth/network-request-failed": "err_network", "auth/popup-closed-by-user": "err_popupClosed",
      "auth/cancelled-popup-request": "err_popupClosed", "auth/popup-blocked": "err_popupBlocked",
      "auth/operation-not-allowed": "err_notAllowed", "auth/unauthorized-domain": "err_domain",
      "auth/operation-not-supported-in-this-environment": "err_unsupportedEnv",
      "auth/requires-recent-login": "err_requiresRecent", "auth/user-disabled": "err_disabled"
    };
    if (code === "app/unavailable") return tr("errUnavailable", { reason: err.message });
    if (map[code]) return tr(map[code]);
    return tr("err_generic", { msg: (err && err.message) || code || "unknown" });
  }

  function showAuthError(message) {
    const box = $("authError");
    box.textContent = message || "";
    box.classList.toggle("hidden", !message);
  }

  function renderAuthBanner() {
    const box = $("authBanner");
    if (!LedgerFirebase.isEnabled) {
      box.textContent = tr("authBanner", { reason: LedgerFirebase.initError || "" });
      box.classList.remove("hidden");
    } else {
      box.classList.add("hidden");
    }
  }

  function setAuthBusy(busy) {
    ["submitAuthBtn", "googleSignInBtn", "guestBtn", "forgotBtn"].forEach((id) => { $(id).disabled = busy; });
    $("submitAuthBtn").textContent = busy ? tr("authWorking") : (authMode === "signin" ? tr("continue") : tr("createAccount"));
  }

  document.querySelectorAll(".login-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".login-tab").forEach((x) => x.classList.remove("active"));
      tab.classList.add("active");
      authMode = tab.dataset.mode;
      $("loginPassword").autocomplete = authMode === "signin" ? "current-password" : "new-password";
      $("submitAuthBtn").textContent = authMode === "signin" ? tr("continue") : tr("createAccount");
      showAuthError("");
    });
  });

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthError("");
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    if (!email) return showAuthError(tr("errEnterEmail"));
    if (!password) return showAuthError(tr("errEnterPassword"));
    if (authMode === "signup" && password.length < 6) return showAuthError(tr("errPasswordShort"));
    if (!LedgerFirebase.isEnabled) return showAuthError(tr("errUnavailable", { reason: LedgerFirebase.initError || "" }));

    setAuthBusy(true);
    try {
      await LedgerFirebase.setPersistence($("rememberMe").checked);
      pendingWelcome = true;
      if (authMode === "signin") {
        await LedgerFirebase.signInWithEmail(email, password);
      } else {
        const result = await LedgerFirebase.signUpWithEmail(email, password);
        toast(result.verificationSent ? tr("verificationSent", { email }) : tr("verificationFailed"), !result.verificationSent);
      }
      $("loginPassword").value = "";
    } catch (err) {
      pendingWelcome = false;
      showAuthError(authErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  });

  $("googleSignInBtn").addEventListener("click", async () => {
    showAuthError("");
    if (!LedgerFirebase.isEnabled) return showAuthError(tr("errUnavailable", { reason: LedgerFirebase.initError || "" }));
    setAuthBusy(true);
    try {
      await LedgerFirebase.setPersistence($("rememberMe").checked);
      pendingWelcome = true;
      await LedgerFirebase.signInWithGoogle();
    } catch (err) {
      pendingWelcome = false;
      showAuthError(authErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  });

  $("forgotBtn").addEventListener("click", async () => {
    showAuthError("");
    const email = $("loginEmail").value.trim();
    if (!email) return showAuthError(tr("errEnterEmail"));
    if (!LedgerFirebase.isEnabled) return showAuthError(tr("errUnavailable", { reason: LedgerFirebase.initError || "" }));
    setAuthBusy(true);
    try {
      await LedgerFirebase.sendPasswordReset(email);
      toast(tr("resetSent", { email }));
    } catch (err) {
      showAuthError(authErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  });

  $("guestBtn").addEventListener("click", () => enterGuest());

  function defaultDisplayName() {
    return (session.displayName || (session.email ? session.email.split("@")[0] : "") || "").slice(0, 60);
  }
  function displayName() {
    if (state.profile.name) return state.profile.name;
    if (session.mode === "guest") return tr("guestUser");
    return defaultDisplayName() || tr("friend");
  }

  function showLogin() {
    cloudReady = false;
    clearTimeout(pushTimer);
    pushDirty = false;
    session = { mode: "none", uid: null, email: "", emailVerified: false, displayName: "", photoURL: "" };
    state = defaultState();            // nothing from the previous user stays in memory
    appEntered = false;
    appRoot.classList.add("hidden");
    loginScreen.classList.remove("hidden", "checking");
    loginScreen.style.display = "flex";
    $("loginPassword").value = "";
    $("currentPasswordInput").value = "";
    $("newPasswordInput").value = "";
    setSyncOverlay(false);
    applyTheme(prefs.theme);
    if (lang !== prefs.language) { lang = prefs.language; }
    applyI18n();
    populateStaticSelects();
    renderAuthBanner();
  }

  function enterGuest() {
    localStorage.setItem(GUEST_FLAG, "1");
    session = { mode: "guest", uid: null, email: "", emailVerified: false, displayName: "", photoURL: "" };
    state = readLocal("guest") || defaultState();
    cloudReady = false;
    enterApp();
  }

  async function onSignedIn(user) {
    const alreadyIn = appEntered && session.mode === "user" && session.uid === user.uid;
    const providers = (user.providerData || []).map((p) => p.providerId);
    session = {
      mode: "user", uid: user.uid, email: user.email || "", emailVerified: !!user.emailVerified,
      displayName: user.displayName || "", photoURL: user.photoURL || "", providers
    };
    if (alreadyIn) { renderProfile(); renderGreeting(); return; }

    localStorage.removeItem(GUEST_FLAG);
    state = readLocal(user.uid) || defaultState();
    if (!state.profile.name) state.profile.name = defaultDisplayName();
    cloudReady = false;
    enterApp();
    if (pendingWelcome) { pendingWelcome = false; toast(tr("welcome", { name: displayName().split(" ")[0] })); }
    await initialSync();
  }

  async function signOutUser() {
    await flushPush();
    const wasGuest = session.mode === "guest";
    localStorage.removeItem(GUEST_FLAG);
    if (wasGuest) { showLogin(); return; }
    try { await LedgerFirebase.signOut(); } catch (e) { console.warn(e); }
    showLogin(); // the auth listener will also fire with null; showLogin is idempotent
  }
  $("logoutBtn").addEventListener("click", signOutUser);
  $("profileLogoutBtn").addEventListener("click", signOutUser);

  function enterApp() {
    loginScreen.style.display = "none";
    loginScreen.classList.add("hidden");
    appRoot.classList.remove("hidden");
    appEntered = true;
    prefs.theme = state.settings.theme; prefs.language = state.settings.language; savePrefs();
    lang = state.settings.language;
    applyI18n();
    populateStaticSelects();
    applyTheme(state.settings.theme);
    if (generateRecurring()) { /* saved inside */ }
    renderGreeting();
    renderProfile();
    renderAll();
    refreshSyncLabel();
    goToPage("home");
  }

  function renderGreeting() {
    const hour = istHour();
    $("greetText").textContent = hour < 12 ? tr("greetMorning") : hour < 17 ? tr("greetAfternoon") : tr("greetEvening");
    $("greetName").textContent = displayName().split(" ")[0];
    setAvatar(avatarSrc());
  }

  function avatarSrc() {
    const url = state.profile.avatar || session.photoURL;
    return url && /^(data:image\/|https:\/\/)/.test(url) ? url : DEFAULT_AVATAR;
  }
  function setAvatar(src) {
    ["avatarImg", "profileAvatarImg"].forEach((id) => {
      const img = $(id);
      img.onerror = () => { img.onerror = null; img.src = DEFAULT_AVATAR; };
      img.src = src;
    });
  }

  /* ---------------------------------------------------------
     PROFILE
  --------------------------------------------------------- */
  function renderProfile() {
    const isUser = session.mode === "user";
    $("profileName").textContent = displayName();
    $("profileEmail").textContent = isUser ? session.email : tr("guestEmail");
    $("profileNameInput").value = state.profile.name || "";
    $("verifyRow").classList.toggle("hidden", !isUser);
    if (isUser) {
      const chip = $("verifyChip");
      chip.textContent = session.emailVerified ? tr("emailVerified") : tr("emailNotVerified");
      chip.classList.toggle("ok", session.emailVerified);
      $("resendVerifyBtn").classList.toggle("hidden", session.emailVerified);
      $("refreshVerifyBtn").classList.toggle("hidden", session.emailVerified);
    }
    const showPw = isUser && (session.providers || []).includes("password");
    $("passwordCard").classList.toggle("hidden", !showPw);
  }

  $("saveProfileBtn").addEventListener("click", async () => {
    const name = $("profileNameInput").value.trim().slice(0, 60);
    if (!name) return toast(tr("nameEmpty"), true);
    state.profile.name = name;
    saveState();
    if (session.mode === "user") { try { await LedgerFirebase.updateDisplayName(name); } catch (e) { console.warn(e); } }
    renderGreeting();
    renderProfile();
    toast(tr("profileUpdated"));
  });

  $("avatarEditBtn").addEventListener("click", () => $("avatarFileInput").click());
  $("avatarFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\//.test(file.type)) return toast(tr("avatarBad"), true);
    if (file.size > 5 * 1024 * 1024) return toast(tr("avatarTooBig"), true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Shrink to 160x160 so the avatar never bloats storage or the cloud document.
        const size = 160;
        const canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        state.profile.avatar = canvas.toDataURL("image/jpeg", 0.8);
        saveState();
        renderGreeting();
      };
      img.onerror = () => toast(tr("avatarBad"), true);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $("changePasswordBtn").addEventListener("click", async () => {
    if (session.mode !== "user") return toast(tr("guestNoPassword"), true);
    if (!(session.providers || []).includes("password")) return toast(tr("noPasswordLogin"), true);
    const cur = $("currentPasswordInput").value;
    const next = $("newPasswordInput").value;
    if (!cur || !next) return toast(tr("fillPasswords"), true);
    if (next.length < 6) return toast(tr("errPasswordShort"), true);
    if (cur === next) return toast(tr("passwordSame"), true);
    const btn = $("changePasswordBtn");
    btn.disabled = true;
    try {
      await LedgerFirebase.changePassword(cur, next);
      $("currentPasswordInput").value = "";
      $("newPasswordInput").value = "";
      toast(tr("passwordUpdated"));
    } catch (err) {
      toast(authErrorMessage(err), true);
    } finally {
      btn.disabled = false;
    }
  });

  $("resendVerifyBtn").addEventListener("click", async () => {
    if (session.mode !== "user") return toast(tr("verifyNeedsLogin"), true);
    if (session.emailVerified) return toast(tr("verifyAlready"));
    try {
      await LedgerFirebase.sendVerificationEmail();
      toast(tr("verificationSent", { email: session.email }));
    } catch (err) { toast(authErrorMessage(err), true); }
  });

  $("refreshVerifyBtn").addEventListener("click", async () => {
    if (session.mode !== "user") return toast(tr("verifyNeedsLogin"), true);
    try {
      const r = await LedgerFirebase.reloadUser();
      session.emailVerified = r.emailVerified;
      renderProfile();
      toast(r.emailVerified ? tr("verifyConfirmed") : tr("verifyStill"), !r.emailVerified);
    } catch (err) { toast(authErrorMessage(err), true); }
  });

  /* ---------------------------------------------------------
     SELECT POPULATION
  --------------------------------------------------------- */
  function setOptions(sel, options, keep) {
    const prev = keep === false ? null : sel.value;
    sel.textContent = "";
    options.forEach((o) => {
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label;
      sel.appendChild(opt);
    });
    if (prev !== null && options.some((o) => o.value === prev)) sel.value = prev;
  }

  function populateAccountSelects() {
    const opts = state.accounts.map((a) => ({ value: a.id, label: a.name }));
    setOptions($("txAccount"), opts);
    setOptions($("transferFrom"), opts);
    setOptions($("transferTo"), opts);
    setOptions($("billAccount"), opts);
  }

  function populateStaticSelects() {
    const catOpts = CATEGORIES.map((c) => ({ value: c.id, label: tr("cat_" + c.id) }));
    const allCat = [{ value: "all", label: tr("allCategories") }].concat(catOpts);
    setOptions($("txCategory"), catOpts);
    setOptions($("searchCategoryFilter"), allCat);
    setOptions($("analyticsCategoryFilter"), allCat);

    setOptions($("analyticsMonthFilter"), Array.from({ length: 12 }, (_, i) => ({
      value: String(i),
      label: new Date(Date.UTC(2000, i, 1)).toLocaleDateString(LOCALES[lang], { month: "long", timeZone: "UTC" })
    })));
    if (!$("analyticsMonthFilter").dataset.init) {
      $("analyticsMonthFilter").value = String(parseInt(todayISO().slice(5, 7), 10) - 1);
      $("analyticsMonthFilter").dataset.init = "1";
    }
    const thisYear = parseInt(todayISO().slice(0, 4), 10);
    const years = [];
    for (let y = thisYear - 4; y <= thisYear + 1; y++) years.push({ value: String(y), label: String(y) });
    setOptions($("analyticsYearFilter"), years);
    if (!$("analyticsYearFilter").dataset.init) {
      $("analyticsYearFilter").value = String(thisYear);
      $("analyticsYearFilter").dataset.init = "1";
    }

    setOptions($("searchTypeFilter"), [
      { value: "all", label: tr("allTypes") }, { value: "income", label: tr("income") }, { value: "expense", label: tr("expense") }
    ]);
    setOptions($("accType"), Object.keys(ACCOUNT_ICONS).map((k) => ({
      value: k, label: tr({ cash: "typeCash", bank: "typeBank", upi: "typeUpi", card: "typeCard", wallet: "typeWallet" }[k])
    })));
    populateAccountSelects();

    // Weekday headers follow the language (Sunday first).
    const wd = $("calWeekdays");
    wd.textContent = "";
    for (let i = 0; i < 7; i++) {
      const sp = document.createElement("span");
      sp.textContent = new Date(Date.UTC(2023, 0, 1 + i)).toLocaleDateString(LOCALES[lang], { weekday: "narrow", timeZone: "UTC" });
      wd.appendChild(sp);
    }
  }

  /* ---------------------------------------------------------
     HOME: balance / budget
  --------------------------------------------------------- */
  function renderBalance() {
    const balances = computeBalances();
    let total = 0;
    balances.forEach((c) => { total += c; });
    const { inc, exp } = monthStats(monthKey(todayISO()));
    $("balanceAmount").textContent = fmtCents(total);
    $("totalIncome").textContent = fmtCents(inc);
    $("totalExpense").textContent = fmtCents(exp);

    const budgetC = cents(state.settings.budget);
    const fill = $("budgetMiniFill");
    const text = $("budgetMiniText");
    if (budgetC > 0) {
      const pct = Math.min(100, (exp / budgetC) * 100);
      fill.style.width = pct + "%";
      fill.classList.toggle("warn", pct >= 90);
      text.textContent = exp > budgetC
        ? tr("budgetOver", { spent: fmtCents(exp), budget: fmtCents(budgetC), over: fmtCents(exp - budgetC) })
        : tr("budgetLeft", { spent: fmtCents(exp), budget: fmtCents(budgetC), left: fmtCents(budgetC - exp) });
    } else {
      fill.style.width = "0%";
      fill.classList.remove("warn");
      text.textContent = tr("notSet");
    }
  }

  // Called after anything that can change this month's expenses.
  function evaluateBudget() {
    const budgetC = cents(state.settings.budget);
    const key = monthKey(todayISO());
    const { exp } = monthStats(key);
    if (budgetC > 0 && exp > budgetC) {
      if (state.settings.budgetWarnedMonth !== key) {
        state.settings.budgetWarnedMonth = key;
        pushNotification(tr("budgetExceeded"), tr("budgetExceededDesc"), "fa-triangle-exclamation");
      }
    } else if (state.settings.budgetWarnedMonth) {
      state.settings.budgetWarnedMonth = "";
    }
  }

  /* ---------------------------------------------------------
     HOME: transaction cards (all user text escaped)
  --------------------------------------------------------- */
  function txIconHTML(cat) {
    return `<div class="tx-icon" style="background:${cat.color}22;color:${cat.color}"><i class="fa-solid ${cat.icon}"></i></div>`;
  }

  function txCardHTML(x) {
    const cat = categoryById(x.category);
    const acc = accountById(x.accountId);
    return `
    <div class="tx-card" data-kind="tx" data-id="${esc(x.id)}">
      ${txIconHTML(cat)}
      <div class="tx-info">
        <div class="tx-title">${esc(x.note || categoryLabel(x.category))}</div>
        <div class="tx-meta">${esc(categoryLabel(x.category))} • ${esc(acc ? acc.name : "—")}</div>
      </div>
      <div class="tx-right">
        <div class="tx-amount ${x.type}">${x.type === "expense" ? "-" : "+"}${esc(fmtMoney(x.amount))}</div>
        <div class="tx-date">${esc(x.time || "")}</div>
        <div class="tx-actions">
          <button class="tx-edit" data-act="tx-edit" title="${esc(tr("edit"))}" aria-label="${esc(tr("edit"))}"><i class="fa-solid fa-pen"></i></button>
          <button class="tx-delete" data-act="tx-delete" title="${esc(tr("delete"))}" aria-label="${esc(tr("delete"))}"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    </div>`;
  }

  function transferCardHTML(x) {
    const from = accountById(x.fromId), to = accountById(x.toId);
    return `
    <div class="tx-card" data-kind="transfer" data-id="${esc(x.id)}">
      <div class="tx-icon" style="background:#9CA4B422;color:#9CA4B4"><i class="fa-solid fa-right-left"></i></div>
      <div class="tx-info">
        <div class="tx-title">${esc(tr("transferTitle"))}</div>
        <div class="tx-meta">${esc(from ? from.name : "—")} → ${esc(to ? to.name : "—")}</div>
      </div>
      <div class="tx-right">
        <div class="tx-amount">${esc(fmtMoney(x.amount))}</div>
        <div class="tx-date">${esc(x.time || "")}</div>
        <div class="tx-actions">
          <button class="tx-delete" data-act="tr-delete" title="${esc(tr("delete"))}" aria-label="${esc(tr("delete"))}"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    </div>`;
  }

  function itemsForDate(date) {
    const items = state.transactions.filter((x) => x.date === date).map((x) => ({ kind: "tx", time: x.time || "", data: x }))
      .concat(state.transfers.filter((x) => x.date === date).map((x) => ({ kind: "transfer", time: x.time || "", data: x })));
    items.sort((a, b) => b.time.localeCompare(a.time));
    return items;
  }
  const itemHTML = (it) => (it.kind === "tx" ? txCardHTML(it.data) : transferCardHTML(it.data));

  function emptyHTML(icon, text) {
    return `<div class="empty-state"><i class="${icon}"></i><p>${esc(text)}</p></div>`;
  }

  let lastRenderedDay = todayISO();
  function renderDaily() {
    const today = todayISO();
    lastRenderedDay = today;
    $("dailyDateLabel").textContent = tr("today") + " · " + fmtDate(today);
    const list = itemsForDate(today);
    $("dailyTxList").innerHTML = list.length ? list.map(itemHTML).join("") : emptyHTML("fa-regular fa-face-smile", tr("noTxToday"));
  }

  /* ---------------------------------------------------------
     SWIPE (Daily / Calendar)
  --------------------------------------------------------- */
  const swipeTrack = $("swipeTrack");
  const swipeViewport = $("swipeViewport");
  let swipeIndex = 0;

  function setSwipe(index) {
    swipeIndex = index;
    swipeTrack.style.transform = `translateX(-${index * 50}%)`;
    document.querySelectorAll(".segment-tab").forEach((tab) => {
      tab.classList.toggle("active", Number(tab.dataset.swipe) === index);
    });
    if (index === 1) renderCalendar();
  }
  document.querySelectorAll(".segment-tab").forEach((tab) => {
    tab.addEventListener("click", () => setSwipe(Number(tab.dataset.swipe)));
  });

  (function enableTouchSwipe() {
    let startX = 0, startY = 0, dx = 0, dragging = false, horizontal = null;
    swipeViewport.addEventListener("touchstart", (e) => {
      startX = e.touches[0].clientX; startY = e.touches[0].clientY;
      dx = 0; dragging = true; horizontal = null;
      swipeTrack.style.transition = "none";
    }, { passive: true });
    swipeViewport.addEventListener("touchmove", (e) => {
      if (!dragging) return;
      const mx = e.touches[0].clientX - startX;
      const my = e.touches[0].clientY - startY;
      if (horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) horizontal = Math.abs(mx) > Math.abs(my);
      if (!horizontal) return;
      dx = mx;
      swipeTrack.style.transform = `translateX(${-swipeIndex * swipeViewport.offsetWidth + dx}px)`;
    }, { passive: true });
    swipeViewport.addEventListener("touchend", () => {
      if (!dragging) return;
      dragging = false;
      swipeTrack.style.transition = "";
      if (dx < -60 && swipeIndex === 0) setSwipe(1);
      else if (dx > 60 && swipeIndex === 1) setSwipe(0);
      else setSwipe(swipeIndex);
      dx = 0;
    });
  })();

  /* ---------------------------------------------------------
     CALENDAR
  --------------------------------------------------------- */
  let calKey = todayISO().slice(0, 7);
  let calSelected = todayISO();

  function renderCalendar() {
    const [year, month] = calKey.split("-").map(Number);
    $("calMonthLabel").textContent = fmtMonthLabel(calKey);

    const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const dim = daysInMonth(year, month);
    const today = todayISO();
    let html = "";
    for (let i = 0; i < firstDay; i++) html += `<div class="cal-cell empty"></div>`;

    const hasItems = new Set();
    state.transactions.forEach((x) => { if (x.date.slice(0, 7) === calKey) hasItems.add(x.date); });
    state.transfers.forEach((x) => { if (x.date.slice(0, 7) === calKey) hasItems.add(x.date); });

    for (let d = 1; d <= dim; d++) {
      const ds = `${calKey}-${pad(d)}`;
      html += `<div class="cal-cell ${ds === today ? "today" : ""} ${ds === calSelected ? "selected" : ""}" data-date="${ds}">
        <span>${d}</span>${hasItems.has(ds) ? '<span class="dot"></span>' : ""}
      </div>`;
    }
    $("calGrid").innerHTML = html;
    $("calMonthTotal").textContent = fmtCents(monthStats(calKey).exp);
    renderCalSelectedList();
  }

  function renderCalSelectedList() {
    $("calSelectedLabel").textContent = calSelected ? fmtDate(calSelected) : tr("selectDate");
    const list = itemsForDate(calSelected);
    $("calTxList").innerHTML = list.length ? list.map(itemHTML).join("") : emptyHTML("fa-regular fa-calendar", tr("noTxDate"));
  }

  $("calGrid").addEventListener("click", (e) => {
    const cell = e.target.closest(".cal-cell[data-date]");
    if (!cell) return;
    calSelected = cell.dataset.date;
    renderCalendar();
  });
  $("calPrevBtn").addEventListener("click", () => { calKey = addMonthsKey(calKey, -1); renderCalendar(); });
  $("calNextBtn").addEventListener("click", () => { calKey = addMonthsKey(calKey, 1); renderCalendar(); });

  /* ---------------------------------------------------------
     TRANSACTIONS: add / edit / delete
  --------------------------------------------------------- */
  const txModal = $("txModalOverlay");
  let currentTxType = "expense";

  function setTxType(type) {
    currentTxType = type;
    document.querySelectorAll(".type-toggle-btn").forEach((b) => b.classList.toggle("active", b.dataset.type === type));
  }
  $("typeExpenseBtn").addEventListener("click", () => setTxType("expense"));
  $("typeIncomeBtn").addEventListener("click", () => setTxType("income"));

  function openTxModal(existing) {
    if (!state.accounts.length) {
      toast(tr("addAccountFirst"), true);
      goToPage("accounts");
      return;
    }
    populateAccountSelects();
    if (existing) {
      $("txModalTitle").textContent = tr("editTransaction");
      $("txId").value = existing.id;
      $("txAmount").value = existing.amount;
      $("txCategory").value = existing.category;
      $("txAccount").value = existing.accountId;
      $("txDate").value = existing.date;
      $("txTime").value = existing.time;
      $("txNote").value = existing.note || "";
      setTxType(existing.type);
    } else {
      $("txModalTitle").textContent = tr("addTransaction");
      $("txForm").reset();
      $("txId").value = "";
      $("txDate").value = todayISO();
      $("txTime").value = nowTime();
      setTxType("expense");
    }
    txModal.classList.remove("hidden");
  }
  const closeTxModal = () => txModal.classList.add("hidden");

  $("addTxBtn").addEventListener("click", () => openTxModal(null));
  $("txModalCloseBtn").addEventListener("click", closeTxModal);
  $("txCancelBtn").addEventListener("click", closeTxModal);

  $("txForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("txId").value;
    const amount = parseAmount($("txAmount").value);
    if (!Number.isFinite(amount) || amount <= 0) return toast(tr("invalidAmount"), true);
    const date = $("txDate").value;
    if (!isValidISO(date)) return toast(tr("invalidDate"), true);
    const accountId = $("txAccount").value;
    if (!accountById(accountId)) return toast(tr("chooseAccount"), true);

    const data = {
      type: currentTxType,
      amount,
      category: CATEGORY_IDS.includes($("txCategory").value) ? $("txCategory").value : "other",
      accountId,
      date,
      time: /^\d{2}:\d{2}$/.test($("txTime").value) ? $("txTime").value : nowTime(),
      note: $("txNote").value.trim().slice(0, 200)
    };

    if (id) {
      const idx = state.transactions.findIndex((x) => x.id === id);
      if (idx > -1) state.transactions[idx] = Object.assign({}, state.transactions[idx], data);
      toast(tr("txUpdated"));
    } else {
      state.transactions.push(Object.assign({ id: uid(), billId: "" }, data));
      toast(tr("txAdded"));
    }
    evaluateBudget();
    saveState();
    closeTxModal();
    renderAll();
  });

  function deleteTransaction(id) {
    const idx = state.transactions.findIndex((x) => x.id === id);
    if (idx === -1) return;
    if (!confirm(tr("deleteTxConfirm"))) return;
    // If this transaction paid a bill, that bill becomes unpaid again.
    state.bills.forEach((b) => { if (b.paidTxId === id || (b.paid && state.transactions[idx].billId === b.id)) { b.paid = false; b.paidTxId = ""; } });
    state.transactions.splice(idx, 1);
    evaluateBudget();
    saveState();
    renderAll();
    toast(tr("txDeleted"));
  }

  function deleteTransfer(id) {
    const idx = state.transfers.findIndex((x) => x.id === id);
    if (idx === -1) return;
    if (!confirm(tr("deleteTxConfirm"))) return;
    state.transfers.splice(idx, 1);
    saveState();
    renderAll();
    toast(tr("transferDeleted"));
  }

  /* ---------------------------------------------------------
     ANALYTICS
  --------------------------------------------------------- */
  let pieChart, barChart, lineChart;
  let analyticsRange = "week";

  function updateAnalyticsFilterVisibility() {
    $("analyticsMonthFilter").classList.toggle("hidden", analyticsRange !== "month");
    $("analyticsYearFilter").classList.toggle("hidden", analyticsRange !== "month" && analyticsRange !== "year");
    $("customRangeRow").classList.toggle("hidden", analyticsRange !== "custom");
  }

  document.querySelectorAll("#analyticsRangeChips .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#analyticsRangeChips .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      analyticsRange = chip.dataset.range;
      renderAnalytics();
    });
  });

  function getChartColors() {
    const dark = document.documentElement.getAttribute("data-theme") !== "light";
    return { grid: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)", text: dark ? "#9CA4B4" : "#5B6270" };
  }

  // Inclusive [from, to] ISO bounds for the selected range, in IST.
  function analyticsBounds() {
    const today = todayISO();
    const month = parseInt($("analyticsMonthFilter").value, 10);
    const year = parseInt($("analyticsYearFilter").value, 10);
    if (analyticsRange === "week") return { from: addDays(today, -6), to: today };
    if (analyticsRange === "month") return { from: `${year}-${pad(month + 1)}-01`, to: clampDate(year, month + 1, 31) };
    if (analyticsRange === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
    let from = $("analyticsFrom").value, to = $("analyticsTo").value;
    if (!isValidISO(from)) from = today.slice(0, 8) + "01";
    if (!isValidISO(to)) to = today;
    return { from, to };
  }

  function trendEndKey(bounds) {
    const today = todayISO();
    if (analyticsRange === "month") return bounds.from.slice(0, 7);
    if (analyticsRange === "year") {
      const y = bounds.from.slice(0, 4);
      return y === today.slice(0, 4) ? today.slice(0, 7) : `${y}-12`;
    }
    if (analyticsRange === "custom") return bounds.to.slice(0, 7);
    return today.slice(0, 7);
  }

  function tooltipMoney(ctx) {
    const v = ctx.parsed && typeof ctx.parsed === "object" ? ctx.parsed.y : ctx.parsed;
    return (ctx.label ? ctx.label + ": " : "") + fmtMoney(v);
  }

  function renderAnalytics() {
    updateAnalyticsFilterVisibility();
    if (typeof Chart === "undefined") return;

    const bounds = analyticsBounds();
    if (bounds.from > bounds.to) { toast(tr("invalidRange"), true); return; }
    const cat = $("analyticsCategoryFilter").value;
    const inCat = (x) => cat === "all" || x.category === cat;
    const colors = getChartColors();

    const tx = state.transactions.filter((x) => x.date >= bounds.from && x.date <= bounds.to && inCat(x));
    const incC = tx.filter((x) => x.type === "income").reduce((s, x) => s + cents(x.amount), 0);
    const expC = tx.filter((x) => x.type === "expense").reduce((s, x) => s + cents(x.amount), 0);
    $("anIncome").textContent = fmtCents(incC);
    $("anExpense").textContent = fmtCents(expC);
    $("anNet").textContent = fmtCents(incC - expC);

    // Pie: expenses by category
    const catTotals = {};
    tx.filter((x) => x.type === "expense").forEach((x) => { catTotals[x.category] = (catTotals[x.category] || 0) + cents(x.amount); });
    const ids = Object.keys(catTotals);
    if (pieChart) pieChart.destroy();
    pieChart = new Chart($("pieChart"), {
      type: "doughnut",
      data: {
        labels: ids.length ? ids.map(categoryLabel) : [tr("noData")],
        datasets: [{ data: ids.length ? ids.map((i) => fromCents(catTotals[i])) : [1], backgroundColor: ids.length ? ids.map((i) => categoryById(i).color) : ["#2A303B"], borderWidth: 0 }]
      },
      options: {
        plugins: {
          legend: { position: "bottom", labels: { color: colors.text, boxWidth: 10, font: { size: 11 } } },
          tooltip: { enabled: ids.length > 0, callbacks: { label: tooltipMoney } }
        },
        cutout: "62%"
      }
    });

    // Bar: income vs expense
    if (barChart) barChart.destroy();
    barChart = new Chart($("barChart"), {
      type: "bar",
      data: { labels: [tr("income"), tr("expense")], datasets: [{ data: [fromCents(incC), fromCents(expC)], backgroundColor: ["#2FB8A0", "#E2574C"], borderRadius: 8, maxBarThickness: 60 }] },
      options: {
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: tooltipMoney } } },
        scales: { x: { grid: { display: false }, ticks: { color: colors.text } }, y: { grid: { color: colors.grid }, ticks: { color: colors.text } } }
      }
    });

    // Line: 6 months of expenses ending at the selected period
    const endKey = trendEndKey(bounds);
    const labels = [], values = [];
    for (let i = 5; i >= 0; i--) {
      const key = addMonthsKey(endKey, -i);
      labels.push(fmtMonthLabel(key, { month: "short", year: "2-digit" }));
      const total = state.transactions
        .filter((x) => x.type === "expense" && x.date.slice(0, 7) === key && inCat(x))
        .reduce((s, x) => s + cents(x.amount), 0);
      values.push(fromCents(total));
    }
    if (lineChart) lineChart.destroy();
    lineChart = new Chart($("lineChart"), {
      type: "line",
      data: { labels, datasets: [{ data: values, borderColor: "#C9A24B", backgroundColor: "rgba(201,162,75,0.15)", fill: true, tension: 0.4, pointRadius: 3, pointBackgroundColor: "#C9A24B" }] },
      options: {
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: tooltipMoney } } },
        scales: { x: { grid: { display: false }, ticks: { color: colors.text } }, y: { grid: { color: colors.grid }, ticks: { color: colors.text } } }
      }
    });
  }

  ["analyticsCategoryFilter", "analyticsMonthFilter", "analyticsYearFilter", "analyticsFrom", "analyticsTo"].forEach((id) => {
    $(id).addEventListener("change", renderAnalytics);
  });

  /* ---------------------------------------------------------
     ACCOUNTS
  --------------------------------------------------------- */
  function renderAccounts() {
    const balances = computeBalances();
    let total = 0;
    balances.forEach((c) => { total += c; });
    $("accountsTotal").textContent = fmtCents(total);

    const container = $("accountList");
    if (!state.accounts.length) { container.innerHTML = emptyHTML("fa-regular fa-credit-card", tr("noAccounts")); return; }
    container.innerHTML = state.accounts.map((a) => {
      let inc = 0, out = 0;
      state.transactions.forEach((x) => { if (x.accountId === a.id) { if (x.type === "income") inc += cents(x.amount); else out += cents(x.amount); } });
      state.transfers.forEach((x) => { if (x.toId === a.id) inc += cents(x.amount); if (x.fromId === a.id) out += cents(x.amount); });
      return `
      <div class="account-card" data-id="${esc(a.id)}">
        <div class="account-icon"><i class="fa-solid ${ACCOUNT_ICONS[a.type] || "fa-wallet"}"></i></div>
        <div class="account-body">
          <div class="account-name">${esc(a.name)}</div>
          <div class="account-sub"><span>${esc(tr("inLabel"))} ${esc(fmtCents(inc))}</span><span>${esc(tr("outLabel"))} ${esc(fmtCents(out))}</span></div>
        </div>
        <div class="account-balance">${esc(fmtCents(balances.get(a.id) || 0))}</div>
        <button class="account-menu-btn" data-act="acc-edit" title="${esc(tr("edit"))}" aria-label="${esc(tr("edit"))}"><i class="fa-solid fa-pen"></i></button>
        <button class="account-menu-btn" data-act="acc-delete" title="${esc(tr("delete"))}" aria-label="${esc(tr("delete"))}"><i class="fa-solid fa-trash"></i></button>
      </div>`;
    }).join("");
  }

  const accModal = $("accModalOverlay");
  function openAccModal(existing) {
    $("accForm").reset();
    if (existing) {
      $("accModalTitle").textContent = tr("editAccount");
      $("accId").value = existing.id;
      $("accName").value = existing.name;
      $("accType").value = existing.type;
      $("accBalance").value = existing.openingBalance;
    } else {
      $("accModalTitle").textContent = tr("addAccount");
      $("accId").value = "";
    }
    accModal.classList.remove("hidden");
  }
  const closeAccModal = () => accModal.classList.add("hidden");
  $("addAccountBtn").addEventListener("click", () => openAccModal(null));
  $("accModalCloseBtn").addEventListener("click", closeAccModal);
  $("accCancelBtn").addEventListener("click", closeAccModal);

  $("accForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("accId").value;
    const name = $("accName").value.trim().slice(0, 60);
    if (!name) return toast(tr("nameEmpty"), true);
    const opening = $("accBalance").value === "" ? 0 : parseAmount($("accBalance").value);
    if (!Number.isFinite(opening)) return toast(tr("invalidAmount"), true);
    const type = ACCOUNT_ICONS[$("accType").value] ? $("accType").value : "bank";
    if (id) {
      const acc = accountById(id);
      if (acc) Object.assign(acc, { name, type, openingBalance: opening }); // history untouched; balance is derived
      toast(tr("accountUpdated"));
    } else {
      state.accounts.push({ id: uid(), name, type, openingBalance: opening });
      toast(tr("accountAdded"));
    }
    saveState();
    closeAccModal();
    renderAll();
  });

  function deleteAccount(id) {
    const acc = accountById(id);
    if (!acc) return;
    if (state.accounts.length <= 1) return toast(tr("accKeepOne"), true);
    if (state.transactions.some((x) => x.accountId === id) || state.transfers.some((x) => x.fromId === id || x.toId === id)) {
      return toast(tr("accDeleteLinked"), true);
    }
    if (state.bills.some((b) => b.accountId === id && !b.paid) || state.recurring.some((r) => r.accountId === id && r.active)) {
      return toast(tr("accDeleteBills"), true);
    }
    const bal = computeBalances().get(id) || 0;
    if (bal !== 0 && !confirm(tr("accDeleteConfirm", { amount: fmtCents(bal) }))) return;
    state.accounts = state.accounts.filter((a) => a.id !== id);
    saveState();
    renderAll();
    toast(tr("accountDeleted"));
  }

  /* ---- Transfers ---- */
  const transferModal = $("transferModalOverlay");
  $("transferBtn").addEventListener("click", () => {
    if (state.accounts.length < 2) return toast(tr("needTwoAccounts"), true);
    populateAccountSelects();
    if ($("transferTo").options.length > 1) $("transferTo").selectedIndex = 1;
    $("transferAmount").value = "";
    transferModal.classList.remove("hidden");
  });
  const closeTransferModal = () => transferModal.classList.add("hidden");
  $("transferModalCloseBtn").addEventListener("click", closeTransferModal);
  $("transferCancelBtn").addEventListener("click", closeTransferModal);

  $("transferForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const fromId = $("transferFrom").value;
    const toId = $("transferTo").value;
    const amount = parseAmount($("transferAmount").value);
    const from = accountById(fromId), to = accountById(toId);
    if (!from || !to) return toast(tr("chooseAccount"), true);
    if (fromId === toId) return toast(tr("sameAccount"), true);
    if (!Number.isFinite(amount) || amount <= 0) return toast(tr("invalidAmount"), true);
    const available = computeBalances().get(fromId) || 0;
    if (cents(amount) > available) {
      return toast(tr("insufficient", { name: from.name, balance: fmtCents(available) }), true);
    }
    state.transfers.push({ id: uid(), fromId, toId, amount, date: todayISO(), time: nowTime() });
    pushNotification(tr("transferDone"), tr("transferNotif", { amount: fmtMoney(amount), from: from.name, to: to.name }), "fa-right-left");
    saveState();
    closeTransferModal();
    renderAll();
    toast(tr("transferDone"));
  });

  /* ---------------------------------------------------------
     BILLS & RECURRING
  --------------------------------------------------------- */
  let billFilter = "all";
  document.querySelectorAll("[data-billfilter]").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("[data-billfilter]").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      billFilter = chip.dataset.billfilter;
      renderBills();
    });
  });

  function billStatus(bill) {
    if (bill.paid) return "paid";
    return bill.dueDate < todayISO() ? "overdue" : "upcoming";
  }

  // Creates the next monthly instances (up to ~1 month ahead). Idempotent: one bill per series per month.
  function generateRecurring() {
    const horizon = addDays(todayISO(), 31);
    let created = 0;
    state.recurring.forEach((r) => {
      if (!r.active) return;
      let guard = 0;
      while (guard++ < 36) {
        const next = addMonthsKey(r.generatedThrough, 1);
        const [y, m] = next.split("-").map(Number);
        const due = clampDate(y, m, r.anchorDay);
        if (due > horizon) break;
        const exists = state.bills.some((b) => b.seriesId === r.id && monthKey(b.dueDate) === next);
        if (!exists) {
          state.bills.push({ id: uid(), name: r.name, amount: r.amount, dueDate: due, repeat: true, accountId: r.accountId, paid: false, paidTxId: "", seriesId: r.id });
          created++;
        }
        r.generatedThrough = next;
      }
    });
    if (created) {
      saveState();
      pushNotification(tr("recurringCreated", { count: created }), "", "fa-rotate");
    }
    return created;
  }

  function renderBills() {
    let list = state.bills.slice();
    if (billFilter !== "all") list = list.filter((b) => billStatus(b) === billFilter);
    list.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const container = $("billList");
    if (!list.length) {
      container.innerHTML = emptyHTML("fa-regular fa-calendar", state.bills.length ? tr("noBills") : tr("noBillsYet"));
      return;
    }
    container.innerHTML = list.map((b) => {
      const status = billStatus(b);
      const acc = accountById(b.accountId);
      return `
      <div class="bill-card" data-id="${esc(b.id)}">
        <div class="bill-status-dot ${status}"></div>
        <div class="bill-info">
          <div class="bill-name">${esc(b.name)}</div>
          <div class="bill-sub">${esc(tr("dueOn", { date: fmtDate(b.dueDate) }))}${b.seriesId && b.repeat ? " · " + esc(tr("monthlyTag")) : ""} · ${esc(tr(status === "paid" ? "paid" : status))}${acc ? " · " + esc(acc.name) : ""}</div>
        </div>
        <div class="bill-amount">${esc(fmtMoney(b.amount))}</div>
        <div class="bill-actions">
          <button data-act="${b.paid ? "bill-unpay" : "bill-pay"}" title="${esc(b.paid ? tr("undoPayment") : tr("markPaid"))}" aria-label="${esc(b.paid ? tr("undoPayment") : tr("markPaid"))}"><i class="fa-solid ${b.paid ? "fa-rotate-left" : "fa-check"}"></i></button>
          <button data-act="bill-edit" title="${esc(tr("edit"))}" aria-label="${esc(tr("edit"))}"><i class="fa-solid fa-pen"></i></button>
          <button data-act="bill-delete" title="${esc(tr("delete"))}" aria-label="${esc(tr("delete"))}"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>`;
    }).join("");
  }

  function payBill(id) {
    const bill = state.bills.find((b) => b.id === id);
    if (!bill || bill.paid) return;
    // Duplicate guard: a payment transaction for this bill may already exist.
    const existing = state.transactions.find((x) => x.billId === bill.id);
    if (existing) { bill.paid = true; bill.paidTxId = existing.id; saveState(); renderAll(); return; }
    const acc = accountById(bill.accountId);
    if (!acc) { toast(tr("billPickAccount"), true); openBillModal(bill); return; }
    const txn = {
      id: uid(), type: "expense", amount: bill.amount, category: "bills", accountId: acc.id,
      date: todayISO(), time: nowTime(), note: bill.name, billId: bill.id
    };
    state.transactions.push(txn);
    bill.paid = true;
    bill.paidTxId = txn.id;
    evaluateBudget();
    saveState();
    renderAll();
    toast(tr("billPaid"));
  }

  function unpayBill(id) {
    const bill = state.bills.find((b) => b.id === id);
    if (!bill || !bill.paid) return;
    if (!confirm(tr("billUndoConfirm"))) return;
    state.transactions = state.transactions.filter((x) => x.billId !== bill.id && x.id !== bill.paidTxId);
    bill.paid = false;
    bill.paidTxId = "";
    evaluateBudget();
    saveState();
    renderAll();
    toast(tr("billUnpaid"));
  }

  const billModal = $("billModalOverlay");
  function openBillModal(existing) {
    if (!state.accounts.length) { toast(tr("addAccountFirst"), true); goToPage("accounts"); return; }
    $("billForm").reset();
    populateAccountSelects();
    if (existing) {
      if (existing.paid) return toast(tr("billPaidFirst"), true);
      $("billModalTitle").textContent = tr("editBill");
      $("billId").value = existing.id;
      $("billName").value = existing.name;
      $("billAmount").value = existing.amount;
      $("billDueDate").value = existing.dueDate;
      $("billRepeat").checked = existing.repeat;
      if (accountById(existing.accountId)) $("billAccount").value = existing.accountId;
    } else {
      $("billModalTitle").textContent = tr("addBill");
      $("billId").value = "";
      $("billDueDate").value = todayISO();
    }
    billModal.classList.remove("hidden");
  }
  const closeBillModal = () => billModal.classList.add("hidden");
  $("addBillBtn").addEventListener("click", () => openBillModal(null));
  $("billModalCloseBtn").addEventListener("click", closeBillModal);
  $("billCancelBtn").addEventListener("click", closeBillModal);

  $("billForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("billId").value;
    const name = $("billName").value.trim().slice(0, 80);
    const amount = parseAmount($("billAmount").value);
    const dueDate = $("billDueDate").value;
    const accountId = $("billAccount").value;
    const repeat = $("billRepeat").checked;
    if (!name) return toast(tr("nameEmpty"), true);
    if (!Number.isFinite(amount) || amount <= 0) return toast(tr("invalidAmount"), true);
    if (!isValidISO(dueDate)) return toast(tr("invalidDate"), true);
    if (!accountById(accountId)) return toast(tr("chooseAccount"), true);
    const anchorDay = parseInt(dueDate.slice(8, 10), 10);

    if (id) {
      const bill = state.bills.find((b) => b.id === id);
      if (!bill) return;
      Object.assign(bill, { name, amount, dueDate, accountId, repeat });
      let series = state.recurring.find((r) => r.id === bill.seriesId);
      if (repeat) {
        if (!series) {
          series = { id: uid(), name, amount, accountId, anchorDay, active: true, generatedThrough: monthKey(dueDate) };
          state.recurring.push(series);
          bill.seriesId = series.id;
        } else {
          Object.assign(series, { name, amount, accountId, anchorDay, active: true });
          // keep later, not-yet-paid occurrences in step with the edit
          state.bills.forEach((b) => {
            if (b.seriesId === series.id && !b.paid && b.id !== bill.id && b.dueDate > bill.dueDate) {
              Object.assign(b, { name, amount, accountId });
            }
          });
          const latest = state.bills.filter((b) => b.seriesId === series.id).map((b) => monthKey(b.dueDate)).sort().pop();
          if (latest && latest > series.generatedThrough) series.generatedThrough = latest;
        }
      } else if (series) {
        series.active = false; // stop generating; drop future unpaid copies
        state.bills = state.bills.filter((b) => !(b.seriesId === series.id && !b.paid && b.id !== bill.id && b.dueDate > bill.dueDate));
      }
      toast(tr("billUpdated"));
    } else {
      const bill = { id: uid(), name, amount, dueDate, repeat, accountId, paid: false, paidTxId: "", seriesId: "" };
      if (repeat) {
        const series = { id: uid(), name, amount, accountId, anchorDay, active: true, generatedThrough: monthKey(dueDate) };
        state.recurring.push(series);
        bill.seriesId = series.id;
      }
      state.bills.push(bill);
      pushNotification(tr("billReminder"), `${name} · ${fmtDate(dueDate)}`, "fa-bell");
      toast(tr("billAdded"));
    }
    generateRecurring();
    saveState();
    closeBillModal();
    renderAll();
  });

  function deleteBill(id) {
    const bill = state.bills.find((b) => b.id === id);
    if (!bill) return;
    if (bill.paid) return toast(tr("billPaidFirst"), true);
    // Deleting one occurrence is safe: the series remembers its last generated month, so it is not recreated.
    state.bills = state.bills.filter((b) => b.id !== id);
    saveState();
    renderBills();
    toast(tr("billDeleted"));
  }

  /* ---------------------------------------------------------
     INBOX
  --------------------------------------------------------- */
  function renderInbox() {
    const unread = state.notifications.filter((n) => !n.read).length;
    const badge = $("inboxBadge");
    badge.textContent = unread;
    badge.classList.toggle("hidden", unread === 0);

    const container = $("notifList");
    if (!state.notifications.length) { container.innerHTML = emptyHTML("fa-regular fa-bell", tr("caughtUp")); return; }
    container.innerHTML = state.notifications.map((n) => `
      <div class="notif-card ${n.read ? "" : "unread"}" data-id="${esc(n.id)}">
        <div class="notif-icon"><i class="fa-solid ${esc(n.icon)}"></i></div>
        <div class="notif-body">
          <div class="notif-title">${esc(n.title)}</div>
          <div class="notif-desc">${esc(n.desc)}</div>
          <div class="notif-time">${esc(new Date(n.time).toLocaleString(LOCALES[lang], { timeZone: TZ }))}</div>
        </div>
      </div>`).join("");
  }

  $("notifList").addEventListener("click", (e) => {
    const card = e.target.closest(".notif-card");
    if (!card) return;
    const n = state.notifications.find((x) => x.id === card.dataset.id);
    if (n && !n.read) { n.read = true; saveState(); renderInbox(); }
  });
  $("markAllReadBtn").addEventListener("click", () => {
    state.notifications.forEach((n) => { n.read = true; });
    saveState();
    renderInbox();
  });

  /* ---------------------------------------------------------
     SEARCH
  --------------------------------------------------------- */
  const searchOverlay = $("searchOverlay");
  $("searchOpenBtn").addEventListener("click", () => { searchOverlay.classList.remove("hidden"); runSearch(); });
  $("searchCloseBtn").addEventListener("click", () => searchOverlay.classList.add("hidden"));

  function runSearch() {
    const q = $("searchInput").value.trim().toLowerCase();
    const cat = $("searchCategoryFilter").value;
    const type = $("searchTypeFilter").value;
    const date = $("searchDateFilter").value;
    const results = state.transactions.filter((x) => {
      if (q) {
        const acc = accountById(x.accountId);
        const hay = `${x.note || ""} ${categoryLabel(x.category)} ${acc ? acc.name : ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (cat !== "all" && x.category !== cat) return false;
      if (type !== "all" && x.type !== type) return false;
      if (date && x.date !== date) return false;
      return true;
    }).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    $("searchResults").innerHTML = results.length ? results.map(txCardHTML).join("") : emptyHTML("fa-solid fa-magnifying-glass", tr("noData"));
  }
  ["searchInput", "searchCategoryFilter", "searchTypeFilter", "searchDateFilter"].forEach((id) => {
    $(id).addEventListener("input", runSearch);
    $(id).addEventListener("change", runSearch);
  });

  /* ---------------------------------------------------------
     SETTINGS
  --------------------------------------------------------- */
  function renderSettings() {
    $("currencySelect").value = state.settings.currency;
    $("languageSelect").value = state.settings.language;
    $("themeSelect").value = state.settings.theme;
    $("notifToggle").checked = state.settings.notifications;
    $("budgetInput").value = state.settings.budget || "";
    $("cloudSyncToggle").checked = session.mode === "user" && prefs.cloudSync;
    $("cloudSyncToggle").disabled = session.mode !== "user";
    refreshSyncLabel();
  }

  $("currencySelect").addEventListener("change", (e) => {
    if (!CURRENCIES.includes(e.target.value)) return;
    state.settings.currency = e.target.value;
    saveState();
    renderAll();
  });
  $("languageSelect").addEventListener("change", (e) => setLanguage(e.target.value));
  $("themeSelect").addEventListener("change", (e) => { if (THEMES.includes(e.target.value)) setTheme(e.target.value); });
  $("themeToggleBtn").addEventListener("click", () => {
    const effective = document.documentElement.getAttribute("data-theme");
    setTheme(effective === "dark" ? "light" : "dark");
  });
  $("notifToggle").addEventListener("change", (e) => { state.settings.notifications = e.target.checked; saveState(); });

  $("cloudSyncToggle").addEventListener("change", async (e) => {
    if (session.mode !== "user") {
      e.target.checked = false;
      return toast(tr("syncGuestToast"), true);
    }
    prefs.cloudSync = e.target.checked;
    savePrefs();
    if (e.target.checked) { cloudReady = false; toast(tr("syncOnToast")); await initialSync(); }
    else { clearTimeout(pushTimer); cloudReady = false; refreshSyncLabel(); toast(tr("syncOffToast")); }
  });

  $("saveBudgetBtn").addEventListener("click", () => {
    const raw = $("budgetInput").value;
    const val = raw === "" ? 0 : parseAmount(raw);
    if (!Number.isFinite(val) || val < 0) return toast(tr("invalidBudget"), true);
    state.settings.budget = val;
    state.settings.budgetWarnedMonth = "";
    evaluateBudget();
    saveState();
    renderBalance();
    toast(tr("budgetSaved"));
  });

  /* ---------------------------------------------------------
     EXPORT / RESTORE
  --------------------------------------------------------- */
  function downloadBlob(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // One row per transaction and per transfer, newest first.
  function exportRows() {
    const header = ["Date", "Time", "Type", "Category", "Account", "To Account", "Amount", "Note"];
    const rows = [];
    state.transactions.forEach((x) => {
      const acc = accountById(x.accountId);
      rows.push({ k: x.date + x.time, r: [x.date, x.time, x.type, categoryLabel(x.category), acc ? acc.name : "", "", x.amount.toFixed(2), x.note || ""] });
    });
    state.transfers.forEach((x) => {
      const f = accountById(x.fromId), t2 = accountById(x.toId);
      rows.push({ k: x.date + x.time, r: [x.date, x.time, "transfer", "", f ? f.name : "", t2 ? t2.name : "", x.amount.toFixed(2), ""] });
    });
    rows.sort((a, b) => b.k.localeCompare(a.k));
    return [header].concat(rows.map((x) => x.r));
  }

  function accountRows() {
    const balances = computeBalances();
    return [["Account", "Type", "Opening balance", "Current balance"]].concat(
      state.accounts.map((a) => [a.name, a.type, a.openingBalance.toFixed(2), fromCents(balances.get(a.id) || 0).toFixed(2)])
    );
  }

  // RFC 4180 quoting + guard against spreadsheet formula injection in text cells.
  function csvCell(v) {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  $("exportCsvBtn").addEventListener("click", () => {
    const csv = exportRows().map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadBlob("ledger-transactions.csv", "\uFEFF" + csv + "\r\n", "text/csv;charset=utf-8");
    toast(tr("csvExported"));
  });

  function htmlTable(rows) {
    return `<table border="1">${rows.map((r, i) => `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${esc(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`).join("")}</table>`;
  }

  $("exportExcelBtn").addEventListener("click", () => {
    const html = `<html><head><meta charset="UTF-8"></head><body><h3>Transactions</h3>${htmlTable(exportRows())}<h3>Accounts</h3>${htmlTable(accountRows())}</body></html>`;
    downloadBlob("ledger-transactions.xls", html, "application/vnd.ms-excel;charset=utf-8");
    toast(tr("excelExported"));
  });

  $("exportPdfBtn").addEventListener("click", () => {
    const win = window.open("", "_blank");
    if (!win) return toast(tr("popupBlocked"), true);
    const html = `<html><head><meta charset="UTF-8"><title>Ledger Export</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#222}h1{font-size:18px}h2{font-size:15px;margin-top:20px}
      table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ddd;padding:6px 8px;font-size:12px;text-align:left}th{background:#f2f2f2}</style></head>
      <body><h1>Ledger — Export</h1><h2>Accounts</h2>${htmlTable(accountRows())}<h2>Transactions</h2>${htmlTable(exportRows())}</body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
    toast(tr("pdfReady"));
  });

  $("exportJsonBtn").addEventListener("click", () => {
    const payload = { app: "ledger", schema: SCHEMA, exportedAt: new Date().toISOString(), data: state };
    downloadBlob(`ledger-backup-${todayISO()}.json`, JSON.stringify(payload, null, 2), "application/json");
    toast(tr("jsonExported"));
  });

  $("restoreBtn").addEventListener("click", () => $("restoreFileInput").click());
  $("restoreFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const raw = isObj(parsed) && isObj(parsed.data) ? parsed.data : parsed;
        if (!isObj(raw) || !(Array.isArray(raw.accounts) || Array.isArray(raw.transactions))) throw new Error("bad");
        if (!confirm(tr("restoreConfirm"))) return;
        const restored = normalizeState(raw);
        restored.profile.name = restored.profile.name || state.profile.name;
        state = restored;
        generateRecurring();
        evaluateBudget();
        saveState();
        afterStateReplaced();
        toast(tr("restored"));
      } catch (err) {
        toast(tr("invalidBackup"), true);
      }
    };
    reader.readAsText(file);
  });

  /* ---------------------------------------------------------
     Delegated clicks for dynamic lists
  --------------------------------------------------------- */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const card = btn.closest("[data-id]");
    const id = card ? card.dataset.id : "";
    switch (btn.dataset.act) {
      case "tx-edit": { const x = state.transactions.find((v) => v.id === id); if (x) openTxModal(x); break; }
      case "tx-delete": deleteTransaction(id); break;
      case "tr-delete": deleteTransfer(id); break;
      case "acc-edit": { const a = accountById(id); if (a) openAccModal(a); break; }
      case "acc-delete": deleteAccount(id); break;
      case "bill-pay": payBill(id); break;
      case "bill-unpay": unpayBill(id); break;
      case "bill-edit": { const b = state.bills.find((v) => v.id === id); if (b) openBillModal(b); break; }
      case "bill-delete": deleteBill(id); break;
      default: break;
    }
  });

  document.querySelectorAll(".nav-btn[data-page]").forEach((btn) => btn.addEventListener("click", () => goToPage(btn.dataset.page)));
  $("profileOpenBtn").addEventListener("click", () => goToPage("profile"));
  $("settingsOpenBtn").addEventListener("click", () => goToPage("settings"));
  $("profileBackBtn").addEventListener("click", () => goToPage("home"));

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    document.querySelectorAll(".modal-overlay:not(.hidden)").forEach((o) => o.classList.add("hidden"));
  });

  /* ---------------------------------------------------------
     Render orchestration
  --------------------------------------------------------- */
  function renderAll() {
    renderBalance();
    renderDaily();
    renderSettings();
    if (swipeIndex === 1) renderCalendar();
    if ($("page-analytics").classList.contains("active")) renderAnalytics();
    if ($("page-accounts").classList.contains("active")) renderAccounts();
    if ($("page-bills").classList.contains("active")) renderBills();
    renderInbox();
  }

  // Midnight (IST) rollover while the app stays open: refresh "today", budget month, recurring bills.
  setInterval(() => {
    if (!appEntered) return;
    if (todayISO() !== lastRenderedDay) {
      generateRecurring();
      renderGreeting();
      renderAll();
    }
  }, 60000);

  /* ---------------------------------------------------------
     Boot
  --------------------------------------------------------- */
  let firstAuthEvent = true;

  async function handleAuth(user) {
    const first = firstAuthEvent;
    firstAuthEvent = false;
    loginScreen.classList.remove("checking");
    if (user) { await onSignedIn(user); return; }
    if (session.mode === "guest") return;               // guests have no Firebase user
    if (first && localStorage.getItem(GUEST_FLAG) === "1") { enterGuest(); return; }
    showLogin();
  }

  function boot() {
    lang = prefs.language;
    applyTheme(prefs.theme);
    applyI18n();
    populateStaticSelects();
    $("analyticsFrom").value = todayISO().slice(0, 8) + "01";
    $("analyticsTo").value = todayISO();
    updateAnalyticsFilterVisibility();
    renderAuthBanner();

    if (!LedgerFirebase.isEnabled) {
      loginScreen.classList.remove("checking");
      loginScreen.style.display = "flex";
      if (localStorage.getItem(GUEST_FLAG) === "1") enterGuest();
      return;
    }
    loginScreen.classList.add("checking"); // hide the form until the saved session is known
    loginScreen.style.display = "flex";
    LedgerFirebase.onAuthChange(handleAuth);
    setTimeout(() => loginScreen.classList.remove("checking"), 6000);
  }

  boot();
})();
