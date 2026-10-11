import ui from "./store-ui";
import { ShopImage } from "./ShopImage";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  X,
  Heart,
  ArrowUpRight,
  Plus,
  Minus,
  ShoppingBag,
  Star,
  Share2,
  Eye,
  EyeOff,
} from "lucide-react";
import { useStore } from "./store";
import { money } from "./api";
import type { Product } from "./types";
export function Modal({
  title,
  children,
  close,
  wide = false,
  drawer = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  drawer?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      aria-labelledby={titleId}
      className={`${wide ? "wide" : ""} ${drawer ? "drawer" : ""}`}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button className="icon" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <ShoppingBag size={34} strokeWidth={1} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <span className="spinner" /> A moment, please…
    </div>
  );
}
export function ErrorBox({
  error,
  retry,
}: {
  error: string;
  retry?: () => void;
}) {
  return (
    <div className="error" role="alert">
      {error}
      {retry && <button onClick={retry}>Try again</button>}
    </div>
  );
}
export function Stars({ rating = 5 }: { rating?: number }) {
  return (
    <span className="stars" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} size={13} fill={i < rating ? "currentColor" : "none"} />
      ))}
    </span>
  );
}
export function ShareProduct({ product: p }: { product: Product }) {
  const { toast } = useStore();
  const [fallback, setFallback] = useState(false),
    [busy, setBusy] = useState(false);
  const url = new URL(
    `/product/${encodeURIComponent(p.id)}`,
    window.location.origin,
  ).href;
  async function share() {
    setBusy(true);
    try {
      if (navigator.share) {
        try {
          await navigator.share({
            title: p.title,
            text: p.title + " — " + ui.brand.name,
            url,
          });
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        toast("Product link copied");
      } catch {
        setFallback(true);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="product-share"
        aria-label={`Share ${p.title}`}
        disabled={busy}
        onClick={() => void share()}
      >
        <Share2 size={17} /> Share
      </button>
      {fallback && (
        <Modal title="Share this product" close={() => setFallback(false)}>
          <label>
            Product link
            <input
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <p>Select and copy this link to share the product.</p>
        </Modal>
      )}
    </>
  );
}
export function PasswordInput({
  value,
  onChange,
  register = false,
}: {
  value: string;
  onChange: (value: string) => void;
  register?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-control">
      <input
        aria-label="Password"
        type={visible ? "text" : "password"}
        required
        minLength={register ? 12 : 1}
        maxLength={72}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={register ? "new-password" : "current-password"}
      />
      <button
        type="button"
        className="icon password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </span>
  );
}
export function GstNote() {
  const { settings } = useStore();
  return settings && settings.taxBasisPoints > 0 ? (
    <small className="gst-note">
      + {settings.taxBasisPoints / 100}% GST at checkout
    </small>
  ) : null;
}
export function ProductCard({
  product: p,
  onQuick,
}: {
  product: Product;
  onQuick?: (p: Product) => void;
}) {
  const [preview, setPreview] = useState(false);
  const { wishes, wish, settings } = useStore();
  const variants = p.variants.filter((v) => v.active);
  const v = variants[0];
  if (!v) return null;
  const discount =
    v.compareAtPrice && v.compareAtPrice > v.price
      ? Math.round((1 - v.price / v.compareAtPrice) * 100)
      : 0;
  return (
    <article className="product-card">
      <div
        className="product-picture"
        onMouseEnter={() => {
          if (window.matchMedia("(hover: hover) and (pointer: fine)").matches)
            setPreview(true);
        }}
      >
        <Link to={`/product/${p.id}`}>
          <ShopImage
            src={p.images[0] || "/images/13816066.jpg"}
            alt={p.title}
            loading="lazy"
          />
          {preview && p.images[1] && (
            <ShopImage
              className="secondary"
              src={p.images[1]}
              alt={`${p.title}, alternate view`}
              loading="lazy"
            />
          )}
        </Link>
        {discount > 0 && <span className="product-badge">−{discount}%</span>}
        <button
          className={`heart icon ${wishes.includes(p.id) ? "selected" : ""}`}
          aria-label={`${wishes.includes(p.id) ? "Remove from" : "Add to"} wishlist: ${p.title}`}
          onClick={() => wish(p.id)}
        >
          <Heart
            size={18}
            fill={wishes.includes(p.id) ? "currentColor" : "none"}
          />
        </button>
        {onQuick && (
          <button className="quick" onClick={() => onQuick(p)}>
            Quick view <Plus size={15} />
          </button>
        )}
      </div>
      <div className="product-meta">
        <span>{p.category?.name ?? p.fabric}</span>
        <span>
          {variants.some((v) => v.stock > 0)
            ? [...new Set(variants.map((v) => v.size))].join(" · ")
            : "Out of stock"}
        </span>
      </div>
      <Link className="product-title" to={`/product/${p.id}`}>
        {p.title}
      </Link>
      <div className="price">
        {money(Math.min(...variants.map((v) => v.price)), settings?.currency)}{" "}
        {v.compareAtPrice != null && v.compareAtPrice > v.price && (
          <del>{money(v.compareAtPrice, settings?.currency)}</del>
        )}
      </div>
      <GstNote />
      <ShareProduct product={p} />
    </article>
  );
}
export function Quantity({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="quantity">
      <button
        aria-label="Decrease quantity"
        onClick={() => onChange(value - 1)}
      >
        <Minus size={14} />
      </button>
      <span>{value}</span>
      <button
        aria-label="Increase quantity"
        onClick={() => onChange(value + 1)}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
export function CartLines() {
  const { cart, quantity, settings } = useStore();
  return (
    <div>
      {cart.map((i) => (
        <div className="cart-line" key={i.variant.id}>
          <ShopImage
            sizes="80px"
            src={i.product.images[0] || "/images/13816066.jpg"}
            alt={i.product.title}
          />
          <div>
            <Link to={`/product/${i.product.id}`}>{i.product.title}</Link>
            <p>
              {i.variant.color} / {i.variant.size}
            </p>
            <Quantity
              value={i.quantity}
              onChange={(q) => quantity(i.variant.id, q)}
            />
          </div>
          <div className="cart-line-end">
            <b>{money(i.variant.price * i.quantity, settings?.currency)}</b>
            <button
              className="text-button"
              onClick={() => quantity(i.variant.id, 0)}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
export function CartDrawer() {
  const { cart, cartOpen, setCartOpen, settings } = useStore();
  if (!cartOpen) return null;
  return (
    <Modal
      title={`Your bag (${cart.reduce((s, i) => s + i.quantity, 0)})`}
      close={() => setCartOpen(false)}
      drawer
    >
      {cart.length ? (
        <>
          <CartLines />
          <div className="drawer-total">
            <div className="between">
              <span>Subtotal</span>
              <b>
                {money(
                  cart.reduce((s, i) => s + i.variant.price * i.quantity, 0),
                  settings?.currency,
                )}
              </b>
            </div>
            <p>GST, shipping and any discounts calculated at checkout.</p>
            <Link
              className="button"
              to="/checkout"
              onClick={() => setCartOpen(false)}
            >
              Continue to checkout <ArrowUpRight size={18} />
            </Link>
            <Link
              className="text-link"
              to="/cart"
              onClick={() => setCartOpen(false)}
            >
              View shopping bag
            </Link>
          </div>
        </>
      ) : (
        <Empty title="Your next favorite is waiting">
          <Link
            className="button"
            to="/shop"
            onClick={() => setCartOpen(false)}
          >
            Explore the collection
          </Link>
        </Empty>
      )}
    </Modal>
  );
}
export function SizeGuide({ close }: { close: () => void }) {
  const [cm, setCm] = useState(false);
  return (
    <Modal title="Find your perfect fit" close={close}>
      <p>
        Body measurements. For a relaxed fit, choose the larger size when
        between sizes.
      </p>
      <div className="segmented">
        <button
          className={!cm ? "active" : ""}
          aria-pressed={!cm}
          onClick={() => setCm(false)}
        >
          Inches
        </button>
        <button
          className={cm ? "active" : ""}
          aria-pressed={cm}
          onClick={() => setCm(true)}
        >
          Centimeters
        </button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Size</th>
            <th>Bust</th>
            <th>Waist</th>
            <th>Hip</th>
          </tr>
        </thead>
        <tbody>
          {["XS", "S", "M", "L", "XL", "XXL"].map((s, i) => (
            <tr key={s}>
              <td>{s}</td>
              {[32 + i * 2, 26 + i * 2, 35 + i * 2].map((v, j) => (
                <td key={j}>{cm ? Math.round(v * 2.54) : v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Measure around the fullest part of your bust and hips, and your natural
        waist. Garment fit may vary by style.
      </p>
    </Modal>
  );
}
