import "./base.css";
import { AdminPassword } from './AdminPassword';
import "./theme.css";
import './upgrades.css';
import {LanguageProvider} from './i18n';
const UpgradeAdmin=lazy(()=>import('./UpgradeAdmin').then(m=>({default:m.UpgradeAdmin})));
import {Rewards,CustomHome} from './UpgradeStore';
import { applyStoreUI } from "./store-ui";
import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { Provider } from "./store";
import { StoreLayout, Home, Shop, ProductPage, InfoPage } from "./Storefront";
import { Account, CartPage, Checkout, Confirmation } from "./Checkout";
import {
  AdminLayout,
  Dashboard,
  AdminProducts,
  ProductEditor,
  Inventory,
  AdminOrders,
  AdminOrderDetail,
  Categories,
  Customers,
  Coupons,
  AdminSettings,
} from "./Admin";
import { EmailAction } from "./EmailAuth";

import { WebTools } from "./WebTools";
applyStoreUI();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Provider>
       <LanguageProvider>
        <WebTools />
        <Routes>
          <Route element={<StoreLayout />}>
            <Route index element={<CustomHome fallback={<Home />}/>} />
            <Route path="rewards" element={<Rewards/>}/>
            <Route path="shop" element={<Shop />} />
            <Route path="wishlist" element={<Shop wishlist />} />
            <Route path="product/:id" element={<ProductPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="checkout" element={<Checkout />} />
            <Route path="confirmation/:id" element={<Confirmation />} />
            <Route
              path="account/forgot-password"
              element={<EmailAction key="forgot" kind="forgot" />}
            />
            <Route
              path="account/reset"
              element={<EmailAction key="reset" kind="reset" />}
            />
            <Route
              path="account/verify"
              element={<EmailAction key="verify" kind="verify" />}
            />
            <Route path="account" element={<Account />} />
            <Route path="about" element={<InfoPage />} />
            <Route path="policies/:kind" element={<InfoPage />} />
            <Route
              path="*"
              element={
                <div className="section empty">
                  <h1>This page wandered off.</h1>
                  <Link className="button" to="/">
                    Back to the boutique
                  </Link>
                </div>
              }
            />
          </Route>
          <Route path="admin" element={<AdminLayout />}>
            <Route path="upgrades" element={<Suspense fallback={<p>Loading business tools…</p>}><UpgradeAdmin/></Suspense>}/>
            <Route index element={<Dashboard />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="products/new" element={<ProductEditor />} />
            <Route path="products/:id" element={<ProductEditor />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="categories" element={<Categories />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="orders/:id" element={<AdminOrderDetail />} />
            <Route path="customers" element={<Customers />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="settings" element={<><AdminSettings /><AdminPassword /></>} />
          </Route>
        </Routes>
       </LanguageProvider>
      </Provider>
    </BrowserRouter>
  </StrictMode>,
);
