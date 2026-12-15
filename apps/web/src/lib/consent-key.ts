/** Where a store's visitor's cookie choice is kept (localStorage): read by the banner and by KIKI Studio's privacy cards. */
export const consentKey = (host: string) => `kiki.consent:${host}`;
