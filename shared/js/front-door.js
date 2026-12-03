// The site's front door (an address with no page name): on to the login page, keeping the address's query.
// A file, not a line inside index.html, so the Content-Security-Policy can forbid inline scripts.
location.replace('login.html' + location.search);
