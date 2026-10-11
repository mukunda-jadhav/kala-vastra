import { mergeCarts, serialQueue } from "./cart-sync";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { api, getToken } from "./api";
import type { CartLine, Product, Settings, User, Variant } from "./types";
type Store = {
  user: User | null;
  ready: boolean;
  settings: Settings | null;
  cart: CartLine[];
  wishes: string[];
  toast: (s: string) => void;
  setUser: (u: User | null) => void;
  reloadSettings: () => Promise<void>;
  login: (token: string) => Promise<void>;
  logout: () => void;
  ensureGuest: () => Promise<void>;
  add: (p: Product, v: Variant, q?: number) => void;
  quantity: (id: string, q: number) => void;
  clear: () => void;
  wish: (id: string) => void;
  cartOpen: boolean;
  setCartOpen: (b: boolean) => void;
};
const Context = createContext<Store>(null!);
function saved<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function Provider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [settings, setSettings] = useState<Settings | null>(null),
    [cart, setCart] = useState<CartLine[]>(() => saved("rose-cart", [])),
    [wishes, setWishes] = useState<string[]>(() => saved("rose-wishes", [])),
    [message, setMessage] = useState(""),
    [cartOpen, setCartOpen] = useState(false);
  const currentCart = useRef(cart),
    generation = useRef(0),
    revision = useRef<number | null>(null),
    syncBlocked = useRef(!!getToken()),
    enqueue = useRef(serialQueue());
  const setCurrent = (next: CartLine[]) => {
    currentCart.current = next;
    setCart(next);
  };
  const decode = (remote: any): CartLine[] =>
    remote?.items?.map((i: any) => ({
      product: i.variant.product,
      variant: i.variant,
      quantity: i.quantity,
    })) ?? [];
  const toast = (text: string) => setMessage(text);
  const reloadSettings = async () => setSettings(await api("/settings"));
  useEffect(() => {
    let active = true;
    const token = getToken();
    reloadSettings().catch((e) => toast(e.message));
    if (!token) {
      setReady(true);
      syncBlocked.current = false;
      return;
    }
    Promise.all([api<User>("/auth/me"), api("/cart"), api<any[]>("/wishlist")])
      .then(([account, remote, wishlist]) => {
        if (!active || getToken() !== token) return;
        setUser(account);
        revision.current = remote?.revision ?? 0;
        syncBlocked.current = false;
        const owner = localStorage.getItem("rose-cart-owner");
        const next =
          owner === account.id
            ? decode(remote)
            : mergeCarts(decode(remote), currentCart.current);
        localStorage.setItem("rose-cart-owner", account.id);
        setWishes(wishlist.map((i) => i.productId));
        if (owner === account.id) setCurrent(next);
        else saveCart(next);
      })
      .catch((e) => {
        if (active) {
          const message = (e as Error).message;
          if (
            /Authentication required|Invalid token|Account unavailable/.test(
              message,
            )
          ) {
            sessionStorage.removeItem("rose-token");
            syncBlocked.current = false;
            toast("Please sign in again to restore your saved cart.");
          } else {
            syncBlocked.current = true;
            toast(message + " Refresh to reconnect your cart.");
          }
        }
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(""), 4500);
      return () => clearTimeout(t);
    }
  }, [message]);
  useEffect(() => {
    localStorage.setItem("rose-cart", JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    localStorage.setItem("rose-wishes", JSON.stringify(wishes));
  }, [wishes]);
  const saveCart = (next: CartLine[]) => {
    if (syncBlocked.current) {
      toast("Cart is syncing. Refresh if the connection is unavailable.");
      return;
    }
    setCurrent(next);
    const token = getToken(),
      epoch = generation.current;
    if (!token) return;
    void enqueue.current(async () => {
      if (getToken() !== token || generation.current !== epoch) return;
      try {
        if (revision.current === null) {
          const remote = await api("/cart");
          if (generation.current !== epoch) return;
          revision.current = remote?.revision ?? 0;
        }
        const result = await api("/cart", {
          method: "PUT",
          body: JSON.stringify({
            revision: revision.current,
            items: next.map((i) => ({
              variantId: i.variant.id,
              quantity: i.quantity,
            })),
          }),
        });
        if (generation.current === epoch) revision.current = result.revision;
      } catch (e) {
        if (generation.current !== epoch) return;
        generation.current++;
        revision.current = null;
        syncBlocked.current = true;
        const recovery = generation.current;
        toast((e as Error).message);
        try {
          const remote = await api("/cart");
          if (generation.current === recovery && getToken() === token) {
            revision.current = remote?.revision ?? 0;
            setCurrent(decode(remote));
            syncBlocked.current = false;
            toast(
              "Cart refreshed after a sync conflict. Please review your items.",
            );
          }
        } catch {
          toast(
            "Cart could not sync. Refresh this page before editing your cart.",
          );
        }
      }
    });
  };
  const login = async (token: string) => {
    const local = currentCart.current,
      owner = localStorage.getItem("rose-cart-owner");
    generation.current++;
    revision.current = null;
    syncBlocked.current = false;
    sessionStorage.setItem("rose-token", token);
    const next = await api<User>("/auth/me");
    setUser(next);
    const [remoteCart, remoteWishes] = await Promise.all([
      api("/cart"),
      api<any[]>("/wishlist"),
    ]);
    revision.current = remoteCart?.revision ?? 0;
    const merged =
      owner === next.id
        ? decode(remoteCart)
        : mergeCarts(decode(remoteCart), local);
    localStorage.setItem("rose-cart-owner", next.id);
    saveCart(merged);
    setWishes([
      ...new Set([...wishes, ...remoteWishes.map((i) => i.productId)]),
    ]);
    for (const id of wishes) await api(`/wishlist/${id}`, { method: "PUT" });
  };
  const ensureGuest = async () => {
    if (!getToken()) {
      const { token } = await api("/auth/guest", { method: "POST" });
      sessionStorage.setItem("rose-token", token);
      setUser(await api("/auth/me"));
    }
  };
  return (
    <Context.Provider
      value={{
        user,
        ready,
        settings,
        cart,
        wishes,
        toast,
        setUser,
        reloadSettings,
        login,
        ensureGuest,
        logout: () => {
          generation.current++;
          revision.current = null;
          syncBlocked.current = false;
          sessionStorage.removeItem("rose-token");
          localStorage.removeItem("rose-cart-owner");
          setUser(null);
          setCurrent([]);
          setWishes([]);
        },
        add: (product, variant, q = 1) => {
          const line = currentCart.current.find(
            (i) => i.variant.id === variant.id,
          );
          if ((line?.quantity ?? 0) + q > Math.min(variant.stock, 20)) {
            toast("There isn’t enough stock for that quantity.");
            return;
          }
          saveCart(
            line
              ? currentCart.current.map((i) =>
                  i.variant.id === variant.id
                    ? { ...i, quantity: i.quantity + q }
                    : i,
                )
              : [...currentCart.current, { product, variant, quantity: q }],
          );
          setCartOpen(true);
        },
        quantity: (id, q) => {
          const item = currentCart.current.find((i) => i.variant.id === id);
          if (q > Math.min(item?.variant.stock ?? 0, 20)) {
            toast("Maximum available quantity reached");
            return;
          }
          saveCart(
            q <= 0
              ? currentCart.current.filter((i) => i.variant.id !== id)
              : currentCart.current.map((i) =>
                  i.variant.id === id ? { ...i, quantity: q } : i,
                ),
          );
        },
        clear: () => saveCart([]),
        wish: (id) => {
          const exists = wishes.includes(id);
          setWishes(exists ? wishes.filter((v) => v !== id) : [...wishes, id]);
          if (getToken())
            api(`/wishlist/${id}`, { method: exists ? "DELETE" : "PUT" }).catch(
              (e) => toast(e.message),
            );
        },
        cartOpen,
        setCartOpen,
      }}
    >
      {children}
      {message && (
        <div className="toast" role="status" onClick={() => setMessage("")}>
          {message}
        </div>
      )}
    </Context.Provider>
  );
}
export const useStore = () => useContext(Context);
