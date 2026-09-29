# Social OAuth Skill

Before implementing provider OAuth:
1. Verify current provider documentation and permissions.
2. Document callback URLs and required scopes.
3. Validate state/anti-CSRF handling.
4. Exchange authorization data securely.
5. Identify the correct external account.
6. Store credentials securely.
7. Do not send provider secrets to the browser.
8. Support expiry/revocation/disconnect.
9. Test failed and repeated connections.
