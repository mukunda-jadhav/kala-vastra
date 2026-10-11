import {useLanguage} from './i18n';
import ui from "./store-ui";
import {Tracking} from './UpgradeStore';
import { indiaStates } from "../../src/india-states";
import { RazorpayPayment } from "./RazorpayPayment";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  Package,
  ShieldCheck,
  Truck,
  UserRound,
} from "lucide-react";
import { useStore } from "./store";
import { api, date, invoice, money } from "./api";
import { GoogleSignIn } from "./GoogleSignIn";
import { RegistrationCheck } from "./EmailAuth";
import { useResource } from "./hooks";
import {
  CartLines,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  PasswordInput,
} from "./components";
import type { Address, Order } from "./types";
type Quote = {
  creditUsed?:number;
  paymentMethods?: string[];
  paymentTest?: boolean;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  currency: string;
  taxBasisPoints?: number;
};
export function Summary({ quote }: { quote: Quote | null }) {
  const {t}=useLanguage();
  const { cart, settings } = useStore();
  return (
    <>
      {!quote ? (
        <p className="muted">
          Your total will appear once availability is confirmed.
        </p>
      ) : (
        <div className="totals">
          {[
            ["Subtotal", quote.subtotal],
            ["Discount", -quote.discount],
            ["Shipping", quote.shipping],
            [
              quote.taxBasisPoints !== undefined
                ? `GST (${quote.taxBasisPoints / 100}%)`
                : "GST",
              quote.tax,
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{t(String(label))}</span>
              <span>
                {label === "Shipping" && value === 0
                  ? "Complimentary"
                  : money(Number(value), quote.currency)}
              </span>
            </div>
          ))}
          {!!quote.creditUsed&&<div><span>{t('Store credit')}</span><span>−{money(quote.creditUsed,quote.currency)}</span></div>}
          <div className="grand-total">
            <span>{t('Total')}</span>
            <b>{money(quote.total, quote.currency)}</b>
          </div>
        </div>
      )}
      <p className="secure">
        <ShieldCheck size={16} /> Payment options depend on the items in your
        order
      </p>
    </>
  );
}
export function CartPage() {
  const { cart, toast } = useStore();
  const [code, setCode] = useState(""),
    [applied, setApplied] = useState(
      sessionStorage.getItem("rose-coupon") || "",
    ),
    [quote, setQuote] = useState<Quote | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    if (!cart.length) {
      setQuote(null);
      return;
    }
    let active = true;
    api<Quote>("/quote", {
      method: "POST",
      body: JSON.stringify({
        items: cart.map((i) => ({
          variantId: i.variant.id,
          quantity: i.quantity,
        })),
        couponCode: applied || undefined,
      }),
    })
      .then((v) => {
        if (active) {
          setQuote(v);
          setError("");
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setQuote(null);
        }
      });
    return () => {
      active = false;
    };
  }, [cart, applied]);
  return (
    <div className="section cart-page">
      <div className="breadcrumb">
        <Link to="/">Home</Link> / Shopping bag
      </div>
      <span className="eyebrow">GOOD CHOICES, ALL AROUND</span>
      <h1>Your shopping bag.</h1>
      {cart.length ? (
        <div className="checkout-layout">
          <div>
            <CartLines />
            <Link className="text-link" to="/shop">
              <ArrowLeft size={16} /> Continue exploring
            </Link>
          </div>
          <aside className="order-summary">
            <h3>A lovely little summary</h3>
            <form
              className="promo"
              onSubmit={(e) => {
                e.preventDefault();
                setApplied(code.trim().toUpperCase());
                sessionStorage.setItem(
                  "rose-coupon",
                  code.trim().toUpperCase(),
                );
              }}
            >
              <input
                aria-label="Promo code"
                placeholder="Have a promo code?"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button>Apply</button>
            </form>
            {applied && (
              <p className="between">
                Code: {applied}
                <button
                  className="text-button"
                  onClick={() => {
                    setApplied("");
                    sessionStorage.removeItem("rose-coupon");
                  }}
                >
                  Remove
                </button>
              </p>
            )}
            {error && <ErrorBox error={error} />}
            <Summary quote={quote} />
            <Link to="/checkout" className="button">
              Continue to checkout <ArrowRight size={17} />
            </Link>
          </aside>
        </div>
      ) : (
        <Empty title="Your bag is waiting for something lovely">
          <Link className="button" to="/shop">
            Explore the collection
          </Link>
        </Empty>
      )}
    </div>
  );
}
export function Checkout() {
  const {t}=useLanguage();
  const [useCredit,setUseCredit]=useState(false);
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const emailStatus = useResource<{ enabled: boolean }>("/auth/email-status");
  const { cart, user, ensureGuest, clear, toast } = useStore();
  const navigate = useNavigate();
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [quote, setQuote] = useState<Quote | null>(null),
    [coupon, setCoupon] = useState(sessionStorage.getItem("rose-coupon") || "");
  const [address, setAddress] = useState<Address>({
    name: user && !user.isGuest ? user.name : "",
    email: user && !user.isGuest ? user.email : "",
    phone: "",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postalCode: "",
    country: "IN",
  });
  const [key, setKey] = useState(
    () => sessionStorage.getItem("rose-checkout-key") || crypto.randomUUID(),
  );
  useEffect(() => {
    sessionStorage.setItem("rose-checkout-key", key);
  }, [key]);
  useEffect(() => {
    const fingerprint = JSON.stringify(
      cart.map((i) => [i.variant.id, i.quantity]),
    );
    const old = sessionStorage.getItem("kv-checkout-cart");
    if (old && old !== fingerprint) setKey(crypto.randomUUID());
    sessionStorage.setItem("kv-checkout-cart", fingerprint);
  }, [cart]);
  useEffect(() => {
    if (!cart.length) return;
    let active = true;
    api<Quote>("/quote", {
      method: "POST",
      body: JSON.stringify({
        items: cart.map((i) => ({
          variantId: i.variant.id,
          quantity: i.quantity,
        })),
        couponCode: coupon || undefined,
        useCredit,
        postalCode: /^[1-9][0-9]{5}$/.test(address.postalCode)
          ? address.postalCode
          : undefined,
      }),
    })
      .then((v) => {
        if (active) {
          setQuote(v);
          setError("");
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setQuote(null);
        }
      });
    return () => {
      active = false;
    };
  }, [cart, coupon, address.postalCode,useCredit,user?.id]);
  useEffect(() => {
    if (
      quote?.paymentMethods &&
      !quote.paymentMethods.includes(paymentMethod)
    ) {
      setPaymentMethod(quote.paymentMethods[0] ?? "");
      setKey(crypto.randomUUID());
    }
  }, [quote, paymentMethod]);
  const set = (k: keyof Address, v: string) => {
    setAddress({ ...address, [k]: v });
    setKey(crypto.randomUUID());
  };
  const field = (
    k: keyof Address,
    label: string,
    type = "text",
    required = true,
    pattern?: string,
  ) => (
    <label key={k}>
      {label}
      <input
        type={type}
        required={required}
        pattern={pattern}
        value={address[k]}
        onChange={(e) => set(k, e.target.value)}
        autoComplete={
          (
            {
              name: "name",
              email: "email",
              phone: "tel",
              line1: "address-line1",
              line2: "address-line2",
              city: "address-level2",
              region: "address-level1",
              postalCode: "postal-code",
              country: "country",
            } as Record<string, string>
          )[k]
        }
      />
    </label>
  );
  if (!cart.length)
    return (
      <div className="section">
        <Empty title="Your bag is empty">
          <Link className="button" to="/shop">
            Find something you love
          </Link>
        </Empty>
      </div>
    );
  async function place() {
    setBusy(true);
    setError("");
    try {
      await ensureGuest();
      const order = await api<Order>("/orders", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({
          items: cart.map((i) => ({
            variantId: i.variant.id,
            quantity: i.quantity,
          })),
          shippingAddress: address,
          paymentMethod,
            expectedTotal: quote?.total,
            useCredit,
          couponCode: coupon || undefined,
        }),
      });
      clear();
      sessionStorage.removeItem("rose-checkout-key");
      sessionStorage.removeItem("rose-coupon");
      navigate(`/confirmation/${order.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="section checkout-page">
      <Link to="/cart" className="text-link">
        <ArrowLeft size={16} /> Back to your bag
      </Link>
      <h1>Almost yours.</h1>
      {emailStatus.data?.enabled && (!user || user.isGuest) && (
        <p>
          <Link className="button" to="/account?return=/checkout">
            Sign in or register to verify your email
          </Link>
        </p>
      )}
      <div className="checkout-layout">
        <div>
          <div className="steps">
            {["Contact", "Delivery", "Shipping", "Payment"].map((s, i) => (
              <button
                disabled={i > step}
                className={step === i ? "active" : step > i ? "complete" : ""}
                key={s}
                onClick={() => setStep(i)}
              >
                <span>{step > i ? <Check size={14} /> : i + 1}</span>
                {s}
              </button>
            ))}
          </div>
          <form
            className="checkout-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (step === 1) {
                setBusy(true);
                setError("");
                api(`/delivery/${address.postalCode}`)
                  .then(() => setStep(2))
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              } else if (step < 3) setStep(step + 1);
              else void place();
            }}
          >
            {step === 0 && (
              <>
                <h2>Let’s keep in touch.</h2>
                <p>
                  Use your email for your order record.{" "}
                  {(!user || user.isGuest) && (
                    <Link className="text-link" to="/account?return=/checkout">
                      Already have an account? Sign in
                    </Link>
                  )}
                </p>
                {field("name", "Full name")}
                {field("email", "Email address", "email")}
                {field(
                  "phone",
                  "Phone number",
                  "tel",
                  true,
                  "(\\+91[ -]?)?[6-9][0-9]{9}",
                )}
                <p className="muted">
                  {emailStatus.data?.enabled
                    ? "A verified account email is required to place your order."
                    : "You can check out as a guest. Save your confirmation and invoice to keep your order details."}
                </p>
              </>
            )}
            {step === 1 && (
              <>
                <h2>Where should it go?</h2>
                {field("line1", "Street address")}
                {field(
                  "line2",
                  "Apartment, suite, etc. (optional)",
                  "text",
                  false,
                )}
                <div className="form-grid">
                  {field("city", "City")}
                  <label>
                    State / Union Territory
                    <select
                      required
                      autoComplete="address-level1"
                      value={address.region}
                      onChange={(e) => set("region", e.target.value)}
                    >
                      <option value="">Select state / Union Territory</option>
                      {indiaStates.map((state) => (
                        <option key={state} value={state}>
                          {state}
                        </option>
                      ))}
                    </select>
                  </label>
                  {field(
                    "postalCode",
                    "PIN code",
                    "text",
                    true,
                    "[1-9][0-9]{5}",
                  )}
                  <label>
                    Country
                    <input value="India" readOnly />
                  </label>
                </div>
                <p className="muted">
                  Online payment and COD are available across India, depending
                  on the products in your bag.
                </p>
              </>
            )}
            {step === 2 && (
              <>
                <h2>A little closer to you.</h2>
                <label className="choice-card">
                  <input type="radio" checked readOnly name="shipping" />
                  <Truck size={22} />
                  <span>
                    <b>Standard delivery</b>
                    <small>Estimated 3–7 business days after dispatch</small>
                  </span>
                  <b>
                    {quote?.shipping
                      ? money(quote.shipping, quote.currency)
                      : "Free"}
                  </b>
                </label>
                <p className="muted">
                  Packed in 1–2 business days. Delivery estimates are indicative
                  and depend on your location.
                </p>
                <div className="address-preview">
                  <b>{address.name}</b>
                  <p>
                    {address.line1}, {address.line2} {address.city},{" "}
                    {address.region} {address.postalCode}
                  </p>
                  <button
                    className="text-link"
                    type="button"
                    onClick={() => setStep(1)}
                  >
                    Edit address
                  </button>
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <h2>Your way to pay.</h2>
                {user&&!user.isGuest&&<label className="check-line"><input type="checkbox" checked={useCredit} onChange={e=>{setUseCredit(e.target.checked);setKey(crypto.randomUUID());}}/>Apply available store credit</label>}
                <p className="muted">COD is available up to ₹2,000 including shipping and tax after discounts. Only one active COD order per customer; order again once it is delivered, cancelled or returned.</p>
                {(quote?.paymentMethods ?? []).map((method) => (
                  <label className="choice-card" key={method}>
                    <input
                      type="radio"
                      name="payment"
                      value={method}
                      checked={paymentMethod === method}
                      onChange={() => {
                        setPaymentMethod(method);
                        setKey(crypto.randomUUID());
                      }}
                    />
                    {method === "COD" ? (
                      <Package size={22} />
                    ) : (
                      <CreditCard size={22} />
                    )}
                    <span>
                      <b>
                        {method === "COD"
                          ? t('Cash on delivery')
                          : method==='CREDIT'?t('Store credit'):t('Online payment')}
                      </b>
                      <small>
                        {method === "COD"
                          ? "Pay when your order arrives"
                          : method==='CREDIT'?'Covered by your store balance':"Secure Razorpay checkout · available methods shown there"}
                      </small>
                    </span>
                  </label>
                ))}
                {quote?.paymentMethods?.length === 0 && (
                  <ErrorBox error="No payment method is available for these items and PIN code. Check the products’ payment options or contact the shop." />
                )}
                <div className="address-preview">
                  <b>Delivering to {address.name}</b>
                  <p>
                    {address.line1}, {address.city} {address.postalCode}
                  </p>
                  <p>
                    {address.email} · {address.phone}
                  </p>
                </div>
                <p className="muted">
                  {paymentMethod === "RAZORPAY"
                    ? "Your order is confirmed only after payment verification. Unpaid reservations expire after 45 minutes."
                    : paymentMethod === "CREDIT" ? "Your store credit covers this order." : "Pay the courier when your order arrives."}
                </p>
              </>
            )}
            {error && <ErrorBox error={error} />}
            <button
              className="button"
              disabled={
                busy ||
                !quote ||
                (step === 3 && !paymentMethod) ||
                !!(
                  emailStatus.data?.enabled &&
                  user?.role !== "ADMIN" &&
                  (!user || user.isGuest || !user.emailVerifiedAt)
                )
              }
            >
              {busy
                ? "Placing your order…"
                : step === 3
                  ? `${paymentMethod === "RAZORPAY" ? "Continue to payment" : paymentMethod==='CREDIT'?'Place order with credit':"Place COD order"} · ${money(quote?.total ?? 0, quote?.currency)}`
                  : "Continue"}{" "}
              <ArrowRight size={17} />
            </button>
          </form>
        </div>
        <aside className="order-summary">
          <h3>
            Your lovely finds ({cart.reduce((s, i) => s + i.quantity, 0)})
          </h3>
          {cart.map((i) => (
            <div className="summary-item" key={i.variant.id}>
              <img src={i.product.images[0]} alt={i.product.title} />
              <div>
                <b>{i.product.title}</b>
                <small>
                  {i.variant.color} / {i.variant.size} · Qty {i.quantity}
                </small>
              </div>
              <span>
                {money(i.variant.price * i.quantity, quote?.currency)}
              </span>
            </div>
          ))}
          <input
            aria-label="Discount coupon code"
            value={coupon}
            onChange={(e) => {
              setCoupon(e.target.value.trim().toUpperCase());
              setKey(crypto.randomUUID());
            }}
            placeholder="Enter coupon code"
          />
          <Summary quote={quote} />
        </aside>
      </div>
    </div>
  );
}
export function OrderView({
  order: o,
  onChange,
}: {
  order: Order;
  onChange?: (order: Order) => void;
}) {
  const { toast } = useStore();
  return (
    <>
      {onChange && <RazorpayPayment order={o} saved={onChange} />}
        <Tracking id={o.id}/>
      <div className="order-status">
        <span className={`badge ${o.status.toLowerCase()}`}>{o.status}</span>
        <span>{date(o.createdAt)}</span>
        <span>
          {o.paymentMethod} · {o.paymentStatus}
        </span>
      </div>
      <div className="tracking-steps">
        {["PENDING", "SHIPPED", "DELIVERED"].map((s, i) => (
          <div
            key={s}
            className={
              ["PENDING", "SHIPPED", "DELIVERED"].indexOf(o.status) >= i
                ? "done"
                : ""
            }
          >
            <span>{i + 1}</span>
            {s.toLowerCase()}
          </div>
        ))}
      </div>
      {o.status === "CANCELLED" && <p>This order has been cancelled.</p>}
      {o.trackingNumber && (
        <p>
          Tracking number: <b>{o.trackingNumber}</b>
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Quantity</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {o.items.map((i) => (
              <tr key={i.id}>
                <td>
                  {i.title}
                  <small>
                    {i.color} / {i.size} · {i.sku}
                  </small>
                </td>
                <td>{i.quantity}</td>
                <td>{money(i.unitPrice * i.quantity, o.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="form-grid">
        <div className="address-preview">
          <h4>Delivery address</h4>
          <b>{o.shippingAddress.name}</b>
          <p>
            {o.shippingAddress.line1}
            <br />
            {o.shippingAddress.line2}
            <br />
            {o.shippingAddress.city}, {o.shippingAddress.region}{" "}
            {o.shippingAddress.postalCode}
          </p>
          <p>
            {o.shippingAddress.email}
            <br />
            {o.shippingAddress.phone}
          </p>
        </div>
        <Summary quote={o} />
      </div>
      <div className="order-actions">
        <button
          className="outline"
          onClick={() => invoice(o.id).catch((e) => toast(e.message))}
        >
          <Download size={16} /> Download invoice
        </button>
        {onChange && <CustomerCancel order={o} onChange={onChange} />}
      </div>
    </>
  );
}
function CustomerCancel({
  order,
  onChange,
}: {
  order: Order;
  onChange: (order: Order) => void;
}) {
  const { toast } = useStore();
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (order.status !== "PENDING") return null;
  return (
    <>
      <button
        className="outline"
        onClick={() => {
          setError("");
          setConfirm(true);
        }}
      >
        Cancel order
      </button>
      {confirm && (
        <Modal
          title="Cancel this order?"
          close={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <p>
            You can cancel until the boutique marks your order as shipped. This
            cannot be undone.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              className="outline"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Keep order
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const updated = await api<Order>(
                    `/orders/${order.id}/status`,
                    {
                      method: "PATCH",
                      body: JSON.stringify({ status: "CANCELLED" }),
                    },
                  );
                  onChange(updated);
                  setConfirm(false);
                  toast("Order cancelled");
                } catch (e) {
                  setError((e as Error).message);
                  toast((e as Error).message);
                  try {
                    onChange(await api<Order>(`/orders/${order.id}`));
                  } catch {}
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Cancelling…" : "Confirm cancellation"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Confirmation() {
  const { id } = useParams();
  const { data, setData, error, loading } = useResource<Order>(`/orders/${id}`);
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error || "Order not found"} />;
  return (
    <div className="section confirmation">
      <CheckCircle2 size={46} strokeWidth={1} />
      <span className="eyebrow">
        {data.status === "CANCELLED" || data.paymentMethod === "RAZORPAY"
          ? "ORDER UPDATE"
          : "A LITTLE HAPPINESS IS ON ITS WAY"}
      </span>
      <h1>
        {data.status === "CANCELLED"
          ? "Order cancelled."
          : data.paymentMethod === "RAZORPAY" && data.paymentStatus === "UNPAID"
            ? "Complete your payment."
            : "Order recorded."}
      </h1>
      <p>
        Thank you, {data.shippingAddress.name.split(" ")[0]}. Your order has
        been recorded.
      </p>
      <p className="muted">Order #{data.id.slice(-8).toUpperCase()}</p>
      <OrderView order={data} onChange={setData} />
      <Link className="text-link" to="/shop">
        Back to the collection <ArrowRight size={16} />
      </Link>
    </div>
  );
}
export function Account() {
  const { user, ready, login, logout, toast } = useStore();
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const navigate = useNavigate();
  const [pending, setPending] = useState<{
    registrationToken: string;
    email: string;
  } | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem("kv-pending-signup") || "null");
    } catch {
      return null;
    }
  });
  function remember(result: { registrationToken: string; email: string }) {
    sessionStorage.setItem("kv-pending-signup", JSON.stringify(result));
    setPending(result);
  }
  if (!ready) return <Loading />;
  if (pending)
    return (
      <RegistrationCheck
        pending={pending}
        done={() => {
          sessionStorage.removeItem("kv-pending-signup");
          setPending(null);
          navigate("/account");
        }}
        back={() => {
          sessionStorage.removeItem("kv-pending-signup");
          setPending(null);
        }}
      />
    );
  if (user && !user.isGuest)
    return (
      <div className="section account-page">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR LITTLE CORNER</span>
            <h1>Hello, {user.name.split(" ")[0]}.</h1>
            <p>{user.email}</p>
          </div>
          <button className="outline" onClick={logout}>
            Sign out
          </button>
        </div>
        {user.role === "ADMIN" && (
          <Link className="button" to="/admin">
            Open your boutique studio <ArrowRight size={16} />
          </Link>
        )}
        <Link className="outline" to="/rewards">Rewards, gift cards & notification preferences</Link>
        <AccountOrders />
      </div>
    );
  return (
    <div className="auth-page">
      <div className="auth-image">
        <img
          src="/images/31094892.jpg"
          alt={`${ui.brand.name} occasion edit`}
        />
        <div>
          <span className="eyebrow">YOUR STYLE. YOUR SPACE.</span>
          <h2>
            Good to
            <br />
            <em>have you here.</em>
          </h2>
        </div>
      </div>
      <div className="auth-form">
        <span className="eyebrow">WELCOME TO {ui.brand.name}</span>
        <h1>
          {register ? "Make yourself at home." : "Lovely to see you again."}
        </h1>
        <p>
          {register
            ? "Save your favorites and keep your orders in one place."
            : "Sign in for your saved pieces and order history."}
        </p>
        <GoogleSignIn
          done={() => {
            const next = new URLSearchParams(location.search).get("return");
            navigate(
              next?.startsWith("/") && !next.startsWith("//")
                ? next
                : "/account",
            );
          }}
        />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              if (register) {
                const result = await api("/auth/register", {
                  method: "POST",
                  body: JSON.stringify({ name, email, password }),
                });
                if (result.verificationRequired) {
                  remember(result);
                  setPassword("");
                  return;
                }
              }
              const result = await api("/auth/login", {
                method: "POST",
                body: JSON.stringify({ email, password }),
              });
              if (result.verificationRequired) {
                remember(result);
                setPassword("");
                return;
              }
              await login(result.token);
              navigate(
                new URLSearchParams(location.search)
                  .get("return")
                  ?.startsWith("/")
                  ? new URLSearchParams(location.search).get("return")!
                  : "/account",
              );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {register && (
            <label>
              Your name
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </label>
          )}
          <label>
            Email address
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
          <label>
            Password
            <PasswordInput
              value={password}
              onChange={setPassword}
              register={register}
            />
          </label>
          {register && <small>Use at least 12 characters.</small>}
          {error && <ErrorBox error={error} />}
          <button className="button" disabled={busy}>
            {busy
              ? "One moment…"
              : register
                ? "Verify email to continue"
                : "Sign in"}{" "}
            <ArrowRight size={16} />
          </button>
        </form>
        <Link className="text-link" to="/account/forgot-password">
          Forgot password?
        </Link>
        <p>
          {register ? "Already one of us?" : "New around here?"}{" "}
          <button
            className="text-link"
            onClick={() => {
              setRegister(!register);
              setError("");
            }}
          >
            {register ? "Sign in" : "Create an account"}
          </button>
        </p>
        {user?.isGuest && <AccountOrders />}
      </div>
    </div>
  );
}
function AccountOrders() {
  const { data, setData, error, loading } = useResource<{ data: Order[] }>(
    "/orders?limit=100",
  );
  const [selected, setSelected] = useState<Order | null>(null);
  return (
    <section>
      <h2>Your orders</h2>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data?.data.length ? (
        <>
          {selected ? (
            <>
              <button className="text-link" onClick={() => setSelected(null)}>
                <ArrowLeft size={16} /> All orders
              </button>
              <h3>Order #{selected.id.slice(-8).toUpperCase()}</h3>
              <OrderView
                order={selected}
                onChange={(updated) => {
                  setSelected(updated);
                  setData((current) =>
                    current
                      ? {
                          ...current,
                          data: current.data.map((o) =>
                            o.id === updated.id ? updated : o,
                          ),
                        }
                      : current,
                  );
                }}
              />
            </>
          ) : (
            data?.data.map((o) => (
              <button
                className="order-list-card"
                key={o.id}
                onClick={() => setSelected(o)}
              >
                <Package />
                <span>
                  <b>#{o.id.slice(-8).toUpperCase()}</b>
                  <small>
                    {date(o.createdAt)} · {o.items.length} items
                  </small>
                </span>
                <span className={`badge ${o.status.toLowerCase()}`}>
                  {o.status}
                </span>
                <b>{money(o.total, o.currency)}</b>
                <ArrowRight size={18} />
              </button>
            ))
          )}
        </>
      ) : (
        <Empty title="Your story is just beginning">
          <Link className="button" to="/shop">
            Explore the collection
          </Link>
        </Empty>
      )}
    </section>
  );
}
