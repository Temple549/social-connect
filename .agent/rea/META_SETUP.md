# Meta App Setup

Checked against Meta's documentation on 2026-12-23. Meta changes these rules, so check again before App Review.

## 1. Environment variables (`backend/.env`)

| Name | Value |
|---|---|
| `META_APP_ID`, `META_APP_SECRET` | App Dashboard → App settings → Basic |
| `META_OAUTH_REDIRECT_URI` | `http://localhost:5000/api/v1/social-accounts/meta/callback` locally; the HTTPS address of your API in production |
| `META_API_VERSION` | `v26.0`. Latest is v27.0 (2026-11-04); v26.0 has no end date yet |
| `META_TOKEN_ENCRYPTION_KEY` | Exactly 32 random bytes in base64. Changing it means every account must be reconnected |
| `FRONTEND_URL` | `http://localhost:3000` locally. Users return here |
| `META_LOGIN_CONFIG_ID` | Optional. The Facebook Login for Business configuration ID. When set, it replaces the permission list |

## 2. App Dashboard

Steps 1 to 3 were followed on a real app on 2026-12-23.

1. Create an app with these two **use cases**. Facebook Login for Business is then added automatically.
   - **Manage everything on your Page**
   - **Manage messaging & content on Instagram**, using **API setup with Facebook login**

   Do not choose "Authenticate and request data from users with Facebook Login": it cannot be combined with the Pages use case, and use cases cannot be removed later. An app that has it needs replacing.
2. In each use case, open **Permissions and features** and add every permission in section 3 except `ads_read`. Added ones say "Ready for testing". A missing one makes Facebook answer **Invalid Scopes**. The `instagram_business_*` and messaging permissions are not used.
3. Under Facebook Login for Business → Settings:
   - Client OAuth Login **on**, Web OAuth Login **on**, Strict Mode **on**.
   - **Valid OAuth Redirect URIs:** in production, the exact `META_OAUTH_REDIRECT_URI`; every character must match. Do **not** add a `http://localhost` address: Meta refuses to save it because it is allowed automatically in Development mode. The validator on that page still calls it invalid, which can be ignored.
4. Leave **App settings → Advanced → Require App Secret** **off** for now. Every call made with a user or Page token is signed, but turning this on has not been tested.
5. Optional and recommended by Meta: create a **Configuration** with a *User access token* and the permissions below, then set `META_LOGIN_CONFIG_ID`.

Meta labels "API setup with Facebook login" as legacy and recommends Unified login for new apps. The legacy setup still works and is the one this code uses.

HTTP redirect addresses are allowed only for `localhost`, and only in Development mode.

## 3. Permissions

| Permission | Needed for | Depends on |
|---|---|---|
| `pages_show_list` | Listing Pages | — |
| `pages_read_engagement` | Reading Page content and details | `pages_show_list` |
| `pages_manage_posts` | Publishing to a Page | the two above |
| `pages_read_user_content` | Reading Facebook comments; also required by `instagram_basic` | `pages_show_list` |
| `pages_manage_engagement` | Replying to Facebook comments | `pages_read_user_content`, `pages_show_list` |
| `read_insights` | Page and post insights | `pages_read_engagement`, `pages_show_list` |
| `instagram_basic` | Finding the Instagram account | `pages_read_user_content`, `pages_show_list` |
| `instagram_content_publish` | Publishing to Instagram | `instagram_basic`, `pages_read_engagement`, `pages_show_list` |
| `instagram_manage_comments` | Instagram comments | same as above |
| `instagram_manage_insights` | Instagram insights | same as above |
| `ads_read` | Ads monitoring; separate connection | — |

With Facebook Login for Business, Meta says the person must grant **all** requested permissions or the app gets none. With standard Facebook Login they can decline some. The app handles both.

## 4. Who can connect

- **Facebook Page:** the person needs a role on the Page. Publishing needs the "create content" task or full control. Personal profiles cannot be connected.
- **Instagram:** a **Business** or **Creator** account, linked to a Facebook Page on which the person has a role. Personal accounts are not supported.

## 5. Testing in Development mode

- Only people with a role on the app can connect: Administrator, Developer or Tester. Testers must accept the invitation.
- Use Facebook as your **personal profile**, not as a Page. Otherwise Facebook asks you to switch and the connection does not finish; start it again after switching.
- Facebook's permission screen refuses to work in a narrow window ("Your popup is too small"). Make the window wider.
- Standard Access is enough, so no App Review is needed.
- Posts made while testing can be seen only by people with a role, **until the app goes Live, when they become visible.** Use a test Page.

## 6. Before other people can use it

- **App Review** for Advanced Access on every permission above, with a written use case and screen recording for each.
- **Business Verification.**
- Advanced Access for `public_profile`.
- HTTPS redirect address, privacy policy, and a way to request data deletion.
- After approval, a yearly Data Use Checkup.

## 7. Token lifetime

- The first user token lasts hours. The app exchanges it for one lasting about 60 days, then gets a Page token from it.
- A Page token obtained this way has no expiry date, but ends early if the person changes their password, removes the app or loses their role.
- Meta also limits data access to 90 days after the person was last active in the app. The Accounts screen shows that date when Meta reports one.

## 8. New name and address (2026-12-26)

The app ID, the app secret and the permissions stay. Connected accounts stay connected.

**Now**, under App settings → Basic:

| Field | Value |
|---|---|
| Display name | `Sorowave`. People see it when they connect an account. Meta forbids names with its own brands |
| App icon | `frontend/public/sorowave-logo.png` |
| Contact email | An address the owner reads |

**After sorowave.com is bought and the pages are online** (parts 3 and 4 of the launch):

| Field | Value |
|---|---|
| App domains | `sorowave.com` |
| Privacy Policy URL | `https://sorowave.com/privacy` |
| Terms of Service URL | `https://sorowave.com/terms` |
| User data deletion | `https://sorowave.com/data-deletion` |
| Facebook Login for Business → Settings → Valid OAuth Redirect URIs | `https://api.sorowave.com/api/v1/social-accounts/meta/callback`, exactly like this |
| Category, App purpose | Needed for Live mode |

Do not enter these earlier: Meta checks that the pages answer, and whoever owns the domain could receive the logins.

Meta's page does not say whether a new display name is reviewed, nor the size of the icon. The dashboard shows both.

## Sources

| Page on developers.facebook.com | Used for |
|---|---|
| `/documentation/facebook-login/guides/advanced/manual-flow` | Dialog, cancellation, code exchange, re-asking |
| `/documentation/facebook-login/guides/access-tokens/get-long-lived` | Long-lived tokens |
| `/docs/graph-api/reference/debug_token` | Token inspection |
| `/documentation/facebook-login/facebook-login-for-business` | Configurations, all-or-nothing permissions |
| `/documentation/facebook-login/security` | Exact redirect match, Strict Mode, signed calls |
| `/documentation/development/permissions` | Permissions and dependencies |
| `/documentation/instagram-platform/overview` | Instagram eligibility and Page tasks |
| `/documentation/development/build-and-test/app-modes` | Development and Live mode |
| `/documentation/development/graph-api/changelog` | Versions |
| `/blog/post/2018/06/08/enforce-https-facebook-login/` | HTTP on localhost (2018; no newer statement found) |
