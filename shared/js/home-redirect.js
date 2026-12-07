// The home page (index.html): a host who ticked "Remember me" goes straight to their page, before the page is drawn (this script sits in the
// head, not deferred). ?out=1 forgets the remembered sign-in and shows the page. The rule is in auth-common.js (shared with the login page).
if (window.RtpAuth) window.RtpAuth.goIfRemembered(location.search);   // (nothing if auth-common.js did not load: the page still shows)
