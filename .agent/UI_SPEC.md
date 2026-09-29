# Social Connect UI Specification

This is the product-facing UI contract. The implementation may adapt to the existing frontend stack, but behavior and user flows should remain consistent.

## Public experience

### Landing
- Clear product value proposition
- Primary CTA to register/login
- No fake connected-account data

### Registration
Fields:
- first name
- last name
- email
- password
- workspace name

On success:
- establish authenticated state using the existing backend contract
- route to the authenticated application/onboarding destination

### Login
Fields:
- email
- password

Handle:
- invalid credentials
- suspended account
- server/network failures

## Authenticated shell

Desktop concept:
- sidebar navigation
- top bar with workspace/user context
- main content area

Mobile concept:
- collapsible/drawer navigation
- compact top bar

Primary navigation:
- Dashboard
- Content
- Calendar
- Connected Accounts
- Comments
- Analytics
- Ads
- Settings

Only show modules that are actually available in the current implementation or visibly mark planned features as unavailable.

## Dashboard

Initial dashboard should prioritize actionable information:
- recent content
- scheduled content
- connection status
- high-level performance when API data exists
- recent comments or activity when available

Do not fabricate analytics.

## Content

### Content list
Show:
- caption preview
- status
- created time
- scheduled time when applicable
- media thumbnail/indicator
- available publication status later

Actions:
- create
- view
- edit caption
- schedule

### Create/edit
Initial fields:
- caption
- media upload once Media API is available
- schedule action

Keep publish actions separate from generic editing.

### Content detail
Show:
- caption
- media
- created date
- schedule state
- per-platform publication state once available

## Calendar/scheduling

Show scheduled Content in a calendar/list view.

Use local display timezone while respecting backend stored timestamps.

Scheduling UI must not allow obviously invalid past times before submission.

## Media

Upload interaction:
- select one or more files only when backend contract supports it
- show file name/type/size
- client-side validation for supported type/size
- upload progress if available
- success preview
- server error handling

The backend remains authoritative.

## Connected accounts

Cards for Facebook and Instagram should show:
- platform
- status
- connected account name/identifier when safe to display
- connect action
- reconnect action if expired
- disconnect action

OAuth should normally leave the app through a backend-driven flow and return to a known frontend route.

## Comments

Platform tabs or filters:
- Facebook
- Instagram

Comment row:
- author name as returned by provider
- message/content
- timestamp
- reply control
- reply state

## Analytics

Use metric cards plus charts/tables only when real data exists.

Metrics are provider-dependent.

Always show:
- loading state
- empty state
- provider unavailable state
- error state

## Ads monitoring

V1 monitoring UI should show existing campaigns, not ad creation.

Possible fields depend on backend/provider data, but may include:
- campaign name
- status
- account
- spend
- impressions
- clicks
- reach
- dates

Do not render fields the API does not actually return.

## Visual language

Aim for a polished SaaS dashboard:
- clear hierarchy
- restrained color usage
- strong spacing consistency
- obvious primary actions
- readable tables/cards
- clean status badges
- responsive layouts
- professional but not visually overloaded

The UI should feel like one product, not a collection of separately styled pages.


## SOCIAL CONNECT LANDING PAGE

Primary objective:
Explain the product quickly and drive visitors into registration/demo flow.

Primary audience:
- content creators
- small businesses
- companies managing social media

Primary product promise:
Manage social media activity from one workspace.

Tone:
- professional
- confident
- modern
- clear
- human
- not overly corporate
- not gimmicky

The landing page should feel like a real SaaS product company,
not a template marketplace or AI-generated marketing page.