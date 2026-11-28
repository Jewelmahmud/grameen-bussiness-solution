## GrameenBazar

A React-based, bilingual (Bangla/English) marketplace and inventory/POS front-end designed to connect local bazars and sellers with customers. Includes role-based dashboards, POS workflow, multi-bank POS integration stubs, and optional Asterisk PBX support for a support center.

## Key Features

- **Unified Bazar experience**: Category-specific bazars (Daily, Medicine, Food, Grains, Garments, Cosmetics, Books, Nursery, Electronics, Chemical, Hardware, National, Feed).
- **Location-aware UI**: Persistent user location with `LocationContext` and a selection popup shown on first visit.
- **Cart and Checkout**: Add-to-cart and checkout flow with price formatting for Bangla digits.
- **Role dashboards**: Customer, Store Owner, Admin, Support, Employees.
- **Inventory + POS**: Dedicated `POS System` with Sales, Analytics, Transaction History, and Configuration screens.
- **POS integrations**: Dutch-Bangla POS service and multi-bank abstraction services.
- **Support center (optional)**: Asterisk ARI integration for real-time call events, call controls, and history.
- **Rich UI**: Material UI 5, responsive layout, charts (Recharts), Swiper sliders, Leaflet maps.

## Tech Stack

- **React**: 18.x (CRA)
- **Router**: React Router DOM 6.x
- **UI**: @mui/material 5.x, @emotion
- **HTTP**: axios
- **Editor/Media**: react-quill, html2canvas, jspdf
- **Charts/Maps/Sliders**: recharts, react-leaflet/leaflet, swiper
- **Testing**: @testing-library/react, jest-dom, user-event

## Getting Started

### Prerequisites

- Node.js 18+ and npm 9+ (recommended)

### Install and run

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the app:
   ```bash
   npm start
   ```
3. Open `http://localhost:3000` in your browser.

### Environment configuration

- Create a `.env` file (optional) for API base URL used by POS services:
  ```env
  REACT_APP_API_BASE_URL=http://localhost:8000/api
  ```

- Update API base URL used by `src/services/ApiService.js` if you host a different backend (defaults to `http://bazar.test/api/v1` inside that file).

- For Asterisk PBX integration, see `docs/ASTERISK_SETUP.md` and configure `src/config/asterisk.js` (or pass config to `AsteriskService`).

## Scripts

- `npm start` — start development server
- `npm run build` — build production assets
- `npm test` — run tests (Jest + Testing Library)
- `npm run eject` — eject CRA config

## Project Structure

- `src/`
  - `components/` — shared UI, including `POSIntegration/`
  - `contexts/` — `AuthContext`, `CartContext`, `LocationContext`
  - `pages/` — route pages (admin, store-owner, support, employees, customer, inventory, etc.)
    - `inventory/` — `POSSystem.js`, `SalesPage.js`, `AnalyticsPage.js`, `TransactionHistory.js`, `POSConfiguration.js`
  - `services/` — API and integrations
    - `ApiService.js` — application REST endpoints
    - `dutchBanglaPOSService.js` — DBBL POS endpoints
    - `multiBankPOSService.js` — abstraction for multiple banks
    - `AsteriskService.js` — ARI-based call control/events
  - `config/` — `asterisk.js`, `languages.js`, banner/bazar configs
  - `styles/` — theme and CSS assets
  - `tests/` — basic tests (`auth.test.js`, `components.test.js`, `roles.test.js`)

## Core Routes (high level)

- Public: `/`, `/help`, `/contact`, `/about`, `/search`, `/cart`, `/checkout`
- Bazar: `/daily-bazar`, `/medicine-bazar`, `/food-bazar`, `/grains`, `/garments-bazar`, `/cosmetics-bazar`, `/book-bazar`, `/nursery-bazar`, `/electronics-bazar`, `/chemical-bazar`, `/hardware-bazar`, `/national-bazar`, `/feed-bazar`
- Details: `/daily-bazar/products/:productId`, `/stores/:slug`, `/products/:id`
- Dashboards: `/admin/dashboard`, `/store-owner/dashboard`, `/support/dashboard`, `/employees/dashboard`, `/customer/dashboard`
- Inventory/POS: `/inventory/dashboard`, `/inventory/pos-system` with tabs for Sales, Analytics, Transaction History, Configuration

## POS and Hardware Integration

- See `docs/POS_INTEGRATION_GUIDE.md` for barcode scanners, printers, cash drawer, and payment terminals.
- Services:
  - `src/services/dutchBanglaPOSService.js`
  - `src/services/multiBankPOSService.js`

## Asterisk PBX (Support Center)

- See `docs/ASTERISK_SETUP.md` for ARI setup, dialplan, queues, and credentials.
- Client integration: `src/services/AsteriskService.js` (WebSocket + REST ARI).

## i18n and Locale

- Default languages in `src/config/languages.js` (`bn`, `en`).
- Location-aware components in header and bazar pages. Bangla digit price formatting via `utils/priceUtils.js`.

## Testing

- Run tests:
  ```bash
  npm test
  ```

## Build & Deploy

- Build production assets:
  ```bash
  npm run build
  ```
- Outputs to `build/` (static assets compatible with most static hosts or any SPA-serving backend).

## Documentation

- POS integration: `docs/POS_INTEGRATION_GUIDE.md`
- Asterisk PBX: `docs/ASTERISK_SETUP.md`

## License

No explicit license file was found. If you intend to open source or distribute, add a `LICENSE` file and update this section.

## Acknowledgements

- React, Material UI, React Router, Swiper, Recharts, Leaflet/react-leaflet, Testing Library