import {useLanguage,type Language} from './i18n';
import ui from "./store-ui";
import {UpgradeBar,RecentlyViewed,ProductExtras} from './UpgradeStore';
import { ShopImage } from "./ShopImage";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
  useParams,
} from "react-router-dom";
import {
  Search,
  Heart,
  ShoppingBag,
  UserRound,
  Menu,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Truck,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  X,
  Check,
  Ruler,
  ZoomIn,
  Camera,
  Leaf,
  Package,
} from "lucide-react";
import { useStore } from "./store";
import { api, money, upload } from "./api";
import { useResource } from "./hooks";
import {
  CartDrawer,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  ProductCard,
  Quantity,
  SizeGuide,
  Stars,
  ShareProduct,
  GstNote,
} from "./components";
import type { Product, Category, Review } from "./types";
import ReactMarkdown from "react-markdown";

export function StoreLayout() {
  const {t,language,setLanguage}=useLanguage();
  const categoryMenu = useRef<HTMLDetailsElement>(null);
  const closeCategories = () => {
    if (categoryMenu.current) categoryMenu.current.open = false;
  };
  useEffect(() => {
    const outside = (event: PointerEvent | FocusEvent) => {
      if (
        event.target instanceof Node &&
        !categoryMenu.current?.contains(event.target)
      )
        closeCategories();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && categoryMenu.current?.open) {
        closeCategories();
        categoryMenu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const { settings, cart, wishes, setCartOpen, user } = useStore();
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState(""),
    [size, setSize] = useState(false);
  const navigate = useNavigate(),
    location = useLocation();
  const [candidates, setCandidates] = useState<Product[]>([]);
  useEffect(() => {
    setMenu(false);
    closeCategories();
    setSearch("");
    window.scrollTo(0, 0);
  }, [location.key]);
  useEffect(() => {
    if (search.length < 2) {
      setCandidates([]);
      return;
    }
    const timer = setTimeout(() => {
      api<{ data: Product[] }>(
        `/products?limit=5&search=${encodeURIComponent(search)}`,
      )
        .then((r) => setCandidates(r.data))
        .catch(() => setCandidates([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);
  function submit(e: FormEvent) {
    e.preventDefault();
    navigate(`/shop?search=${encodeURIComponent(search)}`);
    setSearch("");
  }
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="announcement">{ui.home.announcement}</div>
      <header className="store-header">
        <div className="header-main">
          <button
            className="icon mobile-only"
            aria-label="Open navigation"
            aria-expanded={menu}
            aria-haspopup="dialog"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <Link to="/" className="wordmark">
            {ui.brand.logoUrl ? (
              <img
                className="store-logo"
                src={ui.brand.logoUrl}
                alt={(settings?.storeName || ui.brand.name)}
              />
            ) : (
              (settings?.storeName || ui.brand.name)
            )}
            <small>{ui.brand.tagline}</small>
          </Link>
          <form className="search-box" onSubmit={submit}>
            <Search size={18} />
            <input
              aria-label="Search clothing"
              placeholder={t('Search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              className="search-submit"
              type="submit"
              aria-label="Search products"
            >
              <ArrowRight size={18} />
            </button>
            {search.length > 1 && (
              <div className="suggestions">
                {candidates.map((p) => (
                  <Link key={p.id} to={`/product/${p.id}`}>
                    <ShopImage sizes="40px" src={p.images[0]} alt="" />
                    <span>
                      {p.title}
                      <small>
                        {p.fabric} · {p.category.name}
                      </small>
                    </span>
                    <ArrowUpRight size={16} />
                  </Link>
                ))}
                <button type="submit">View all results for “{search}”</button>
              </div>
            )}
          </form>
          <div className="header-actions"><select className="language-corner" aria-label="Language" value={language} onChange={e=>setLanguage(e.target.value as Language)}><option value="en">EN</option><option value="hi">हि</option><option value="mr">मरा</option></select>
            <Link className="icon" aria-label="Your account" to="/account">
              <UserRound size={20} />
            </Link>
            <Link
              className="icon counter"
              aria-label={`Wishlist, ${wishes.length} items`}
              to="/wishlist"
            >
              <Heart size={20} />
              {wishes.length > 0 && <span>{wishes.length}</span>}
            </Link>
            <button
              className="icon counter"
              aria-label="Open shopping bag"
              onClick={() => setCartOpen(true)}
            >
              <ShoppingBag size={20} />
              {cart.length > 0 && (
                <span>{cart.reduce((s, i) => s + i.quantity, 0)}</span>
              )}
            </button>
          </div>
        </div>
        <nav className="store-nav">
          <Link to="/shop?sort=newest">
            {t('New arrivals')} <span className="tiny-dot" />
          </Link>
          <details ref={categoryMenu} className="category-menu">
            <summary>
              {t('Shop clothing')} <ChevronDown size={14} />
            </summary>
            <div>
              {["Ethnic Wear", "Western Wear", "Tops & Tees", "Co-ords"].map(
                (c) => (
                  <Link
                    key={c}
                    onClick={() => {
                      closeCategories();
                      setMenu(false);
                    }}
                    to={`/shop?category=${encodeURIComponent(c)}`}
                  >
                    {c}
                  </Link>
                ),
              )}
            </div>
          </details>
          <Link to="/shop?occasion=Everyday">{t('The everyday edit')}</Link>
          <Link to="/shop?occasion=Occasion">{t('Occasion wear')}</Link>
          <Link className="sale-link" to="/shop?sale=true">
            The sale edit
          </Link>
          <span className="nav-spacer" />
          <Link to="/about">{t('Our story')}</Link>
        </nav>
      </header>
      {menu && (
        <Modal
          title={`Explore ${(settings?.storeName || ui.brand.name)}`}
          close={() => setMenu(false)}
          drawer
        >
          <nav
            className="mobile-nav"
            onClick={(e) => {
              if ((e.target as Element).closest("a")) setMenu(false);
            }}
          >
            <Link to="/shop">{t('All clothing')}</Link>
            <Link to="/shop?sort=newest">{t('New arrivals')}</Link>
            <Link to="/shop?sale=true">{t('The sale edit')}</Link>
            {["Ethnic Wear", "Western Wear", "Tops & Tees", "Co-ords"].map(
              (c) => (
                <Link
                  key={c}
                  onClick={() => {
                    closeCategories();
                    setMenu(false);
                  }}
                  to={`/shop?category=${encodeURIComponent(c)}`}
                >
                  {c}
                </Link>
              ),
            )}
            <Link to="/wishlist">Wishlist</Link>
            <Link to="/account">My account</Link>
          </nav>
        </Modal>
      )}
      <main id="main">
        <UpgradeBar/>
        <Outlet />
        <RecentlyViewed/>
      </main>
      <div className="service-strip">
        <div>
          <Truck />
          <span>
            Delivered with care
            <small>
              Free shipping over{" "}
              {money(
                settings?.freeShippingThreshold ?? 500000,
                settings?.currency,
              )}
            </small>
          </span>
        </div>
        <div>
          <RotateCcw />
          <span>
            A little peace of mind<small>7-day return requests</small>
          </span>
        </div>
        <div>
          <ShieldCheck />
          <span>
            Shop your way<small>Pay on delivery available</small>
          </span>
        </div>
      </div>
      <Footer onSize={() => setSize(true)} />
      {size && <SizeGuide close={() => setSize(false)} />}
      <CartDrawer />
    </>
  );
}
function Footer({ onSize }: { onSize: () => void }) {
  const {t,language,setLanguage}=useLanguage();
  const { settings, toast } = useStore();
  const [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <footer>
      <div className="footer-top">
        <div>
          <Link className="wordmark" to="/">
            {ui.brand.logoUrl ? (
              <img
                className="store-logo"
                src={ui.brand.logoUrl}
                alt={(settings?.storeName || ui.brand.name)}
              />
            ) : (
              (settings?.storeName || ui.brand.name)
            )}
          </Link>
          <p>
            For the days you plan.
            <br />
            And the moments you don’t.
          </p>
          <span className="footer-small">
            A considered wardrobe, made personal.
          </span>
        </div>
        <div>
          <h4>Explore</h4>
          <Link to="/shop">Shop all</Link>
          <Link to="/shop?sort=newest">{t('New arrivals')}</Link>
          <Link to="/about">{t('Our story')}</Link>
        </div>
        <div>
          <h4>Here to help</h4>
          <Link to="/policies/shipping">Shipping & delivery</Link>
          <Link to="/policies/returns">Returns & exchanges</Link>
          <button onClick={onSize}>Size guide</button>
          <Link to="/account">Track your order</Link>
        </div>
        <div className="newsletter">
          <h3>A little note from us.</h3>
          <p>New collections, styling inspiration, and first access.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api("/newsletter", {
                  method: "POST",
                  body: JSON.stringify({ email }),
                });
                setEmail("");
                toast(`You’re on the list. Welcome to ${(settings?.storeName || ui.brand.name)}.`);
              } catch (e) {
                toast((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <input
              aria-label="Email for newsletter"
              type="email"
              placeholder="Your email address"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button disabled={busy} aria-label="Join newsletter">
              <ArrowRight size={20} />
            </button>
          </form>
          <small>
            By subscribing, you agree to our{" "}
            <Link to="/policies/privacy">privacy policy</Link>.
          </small>
        </div>
      </div>
      <div className="footer-bottom">
        <span>
          © {new Date().getFullYear()} {(settings?.storeName || ui.brand.name)}
        </span>
        <Link to="/policies/privacy">Privacy & your data</Link>
        <span className="payment-badge">
          SHOP WITH CARE <ShieldCheck size={14} />
        </span>
      </div>
    </footer>
  );
}
export function Home() {
  const {t,language,setLanguage}=useLanguage();
  const { data, loading, error, reload } = useResource<{ data: Product[] }>(
    "/products?limit=12",
  );
  const categories = useResource<Category[]>("/categories");
  const reviews = useResource<Review[]>("/reviews");
  const [hero, setHero] = useState(0),
    [quick, setQuick] = useState<Product | null>(null),
    [occasion, setOccasion] = useState("Everyday"),
    [reviewIndex, setReviewIndex] = useState(0);
  const { settings } = useStore();
  const slides = ui.home.slides;
  const slide = slides[hero % slides.length];
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <span /> {slide.eyebrow}
          </span>
          <h1>{slide.title}</h1>
          <p>{slide.text}</p>
          <Link className="button" to={slide.link}>
            {ui.home.heroButton} <ArrowUpRight size={18} />
          </Link>
          <div className="hero-foot">
            <span>LESS ORDINARY. MORE YOU.</span>
            <div>
              {slides.map((_, i) => (
                <button
                  key={i}
                  aria-label={`Show collection ${i + 1}`}
                  aria-pressed={hero === i}
                  className={hero === i ? "active" : ""}
                  onClick={() => setHero(i)}
                >
                  {String(i + 1).padStart(2, "0")}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="hero-image">
          <ShopImage
            loading="eager"
            fetchPriority="high"
            sizes="(max-width: 650px) 100vw, 54vw"
            src={slide.image}
            alt="A woman discovering a collection of natural, softly colored clothing"
          />
          <span className="hero-caption">
            THE ART OF EVERYDAY DRESSING <ArrowUpRight size={17} />
          </span>
        </div>
      </section>
      <section className="section categories-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FIND YOUR KIND OF BEAUTIFUL</span>
            <h2>Every mood. Every moment.</h2>
          </div>
          <Link className="text-link" to="/shop">
            Shop all clothing <ArrowRight size={16} />
          </Link>
        </div>
        <div className="category-grid">
          {(categories.data ?? []).map((c, i) => (
            <Link
              to={`/shop?category=${encodeURIComponent(c.name)}`}
              key={c.id}
            >
              <div>
                <ShopImage
                  src={
                    c.bannerUrl ||
                    `/images/${[15226362, 7945664, 3701283, 13816066][i % 4]}.jpg`
                  }
                  alt={c.name}
                  loading="lazy"
                />
              </div>
              <span>
                {c.name}
                <ArrowUpRight size={19} />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <section className="section arrivals">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FRESH FROM THE STUDIO</span>
            <h2>Your next favorites.</h2>
          </div>
          <Link className="text-link" to="/shop?sort=newest">
            View new arrivals <ArrowRight size={16} />
          </Link>
        </div>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox error={error} retry={reload} />
        ) : (
          <div className="product-grid">
            {data?.data.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} onQuick={setQuick} />
            ))}
          </div>
        )}
      </section>
      <BestSellers onQuick={setQuick} />
      <section className="editorial">
        <div className="editorial-image">
          <ShopImage
            src="/images/3701283.jpg"
            alt="Relaxed white top and neutral trousers"
            loading="lazy"
          />
        </div>
        <div>
          <span className="eyebrow">THE SLOW MORNING CLUB</span>
          <h2>
            Unhurried days.
            <br />
            <em>Effortless dressing.</em>
          </h2>
          <p>
            For coffee runs, long lunches, and everything in between. Meet the
            pieces you’ll reach for on repeat.
          </p>
          <Link className="text-link" to="/shop?occasion=Everyday">
            Meet your everyday wardrobe <ArrowRight size={18} />
          </Link>
          <Leaf size={42} strokeWidth={1} />
        </div>
      </section>
      <section className="section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">WHAT’S ON YOUR CALENDAR?</span>
            <h2>Dress for the feeling.</h2>
          </div>
          <div className="tabs">
            {["Everyday", "Occasion", "Work"].map((o) => (
              <button
                className={occasion === o ? "active" : ""}
                aria-pressed={occasion === o}
                key={o}
                onClick={() => setOccasion(o)}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
        <div className="product-grid">
          {data?.data
            .filter((p) => p.occasion === occasion)
            .slice(0, 4)
            .map((p) => (
              <ProductCard key={p.id} product={p} onQuick={setQuick} />
            ))}
        </div>
        {data && !data.data.some((p) => p.occasion === occasion) && (
          <Empty title="A new edit is on its way">
            <Link to="/shop" className="text-link">
              Explore all styles <ArrowRight size={16} />
            </Link>
          </Empty>
        )}
      </section>
      {reviews.data && reviews.data.length > 0 && (
        <section className="review-section">
          <span className="eyebrow">NOTES FROM YOUR WARDROBES</span>
          <Stars
            rating={reviews.data[reviewIndex % reviews.data.length].rating}
          />
          <blockquote>
            “{reviews.data[reviewIndex % reviews.data.length].text}”
          </blockquote>
          <p>
            {reviews.data[reviewIndex % reviews.data.length].user.name} ·
            Verified purchase
          </p>
          <div>
            <button
              className="icon"
              aria-label="Previous review"
              onClick={() =>
                setReviewIndex(
                  (reviewIndex + reviews.data!.length - 1) %
                    reviews.data!.length,
                )
              }
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              aria-label="Next review"
              onClick={() => setReviewIndex(reviewIndex + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </section>
      )}
      <section className="section social-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">A LITTLE EVERYDAY INSPIRATION</span>
            <h2>The {ui.brand.name} journal.</h2>
          </div>
          {settings?.instagramUrl && (
            <a
              className="text-link"
              href={settings.instagramUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Camera size={17} /> Follow along <ArrowUpRight size={15} />
            </a>
          )}
        </div>
        <div className="social-grid">
          {[30055131, 31649583, 7945664, 2723623].map((id, i) => (
            <Link
              to={`/shop?category=${encodeURIComponent(i === 3 ? "Ethnic Wear" : i === 2 ? "Tops & Tees" : "Western Wear")}`}
              key={id}
            >
              <ShopImage
                src={`/images/${id}.jpg`}
                alt={
                  [
                    "Occasion dressing inspiration",
                    "Thoughtful dress details",
                    "Everyday outfit inspiration",
                    "Modern ethnic style",
                  ][i]
                }
                loading="lazy"
              />
              <ArrowUpRight />
            </Link>
          ))}
        </div>
      </section>
      {quick && <QuickView product={quick} close={() => setQuick(null)} />}
    </>
  );
}
export function Shop({ wishlist = false }: { wishlist?: boolean }) {
  const {t,language,setLanguage}=useLanguage();
  const [params, setParams] = useSearchParams();
  const { wishes } = useStore();
  const [quick, setQuick] = useState<Product | null>(null),
    [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ limit: "12", page: String(page) });
  for (const key of [
    "search",
    "category",
    "fabric",
    "pattern",
    "occasion",
    "size",
    "color",
    "sale",
    "sort",
  ])
    if (params.get(key)) query.set(key, params.get(key)!);
  if (params.get("max"))
    query.set("maxPrice", String(Number(params.get("max")) * 100));
  if (params.get("stock")) query.set("inStock", "true");
  if (wishlist) query.set("ids", wishes.join(",") || "none");
  const { data, error, loading, reload } = useResource<{
    data: Product[];
    total: number;
  }>(`/products?${query}`);
  const categories = useResource<Category[]>("/categories");
  const facets = useResource<{
    colors: string[];
    fabrics: string[];
    patterns: string[];
  }>("/catalog-facets");
  const change = (key: string, value: string) => {
    const p = new URLSearchParams(params);
    value ? p.set(key, value) : p.delete(key);
    setParams(p);
    setPage(1);
  };
  const products = data?.data ?? [];
  const total = data?.total ?? 0;
  const max = Number(params.get("max") || 20000) * 100;
  const sort = params.get("sort") || "newest";
  const filters = (
    <>
      <div className="between">
        <h3>Filter by</h3>
        <button
          className="text-button"
          onClick={() => {
            setParams({});
            setPage(1);
          }}
        >
          Reset all
        </button>
      </div>
      <details open>
        <summary>
          Category <ChevronDown size={16} />
        </summary>
        {categories.data?.map((c) => (
          <label className="check-row" key={c.id}>
            <input
              type="checkbox"
              checked={params.get("category") === c.name}
              onChange={(e) =>
                change("category", e.target.checked ? c.name : "")
              }
            />
            {c.name}
          </label>
        ))}
      </details>
      <details open>
        <summary>
          Size <ChevronDown size={16} />
        </summary>
        <div className="size-options">
          {["XS", "S", "M", "L", "XL", "XXL"].map((s) => (
            <button
              key={s}
              className={params.get("size") === s ? "active" : ""}
              aria-pressed={params.get("size") === s}
              onClick={() => change("size", params.get("size") === s ? "" : s)}
            >
              {s}
            </button>
          ))}
        </div>
      </details>
      <details open>
        <summary>
          Price range <ChevronDown size={16} />
        </summary>
        <input
          aria-label="Maximum price"
          type="range"
          min="500"
          max="20000"
          step="100"
          value={max / 100}
          onChange={(e) => change("max", e.target.value)}
        />
        <div className="between">
          <span>₹0</span>
          <span>₹{(max / 100).toLocaleString("en-IN")}</span>
        </div>
      </details>
      <details open>
        <summary>
          Color <ChevronDown size={16} />
        </summary>
        <div className="filter-colors">
          {(facets.data?.colors ?? []).map((c) => (
            <button
              key={c}
              className={params.get("color") === c ? "active" : ""}
              aria-label={`Filter ${c}`}
              aria-pressed={params.get("color") === c}
              onClick={() =>
                change("color", params.get("color") === c ? "" : c)
              }
            >
              {params.get("color") === c && (
                <Check size={15} aria-hidden="true" />
              )}
              {c}
            </button>
          ))}
        </div>
      </details>
      {["fabric", "pattern"].map((key) => (
        <details key={key}>
          <summary>
            {key[0].toUpperCase() + key.slice(1)} <ChevronDown size={16} />
          </summary>
          {(key === "fabric"
            ? (facets.data?.fabrics ?? [])
            : (facets.data?.patterns ?? [])
          ).map((v) => (
            <label className="check-row" key={v}>
              <input
                type="checkbox"
                checked={params.get(key) === v}
                onChange={(e) => change(key, e.target.checked ? v : "")}
              />
              {v}
            </label>
          ))}
        </details>
      ))}
      <label className="check-row">
        <input
          type="checkbox"
          checked={!!params.get("stock")}
          onChange={(e) => change("stock", e.target.checked ? "true" : "")}
        />
        In stock only
      </label>
    </>
  );
  return (
    <div className="section shop">
      <div className="breadcrumb">
        <Link to="/">Home</Link> / {wishlist ? "Wishlist" : "The collection"}
      </div>
      <div className="shop-heading">
        <span className="eyebrow">
          {wishlist ? "SAVED, JUST FOR YOU" : "YOUR WARDROBE STARTS HERE"}
        </span>
        <h1>
          {wishlist
            ? "The love list."
            : params.get("category") || "The collection."}
        </h1>
        <p>
          {wishlist
            ? "Keep the pieces you love close."
            : "A thoughtful edit of pieces for the way you live."}
        </p>
      </div>
      <div className="catalog-toolbar">
        <span>{total} pieces to discover</span>
        <button
          className="outline mobile-only"
          onClick={() => setFiltersOpen(true)}
        >
          <SlidersHorizontal size={16} /> Filters
        </button>
        <label>
          Sort by{" "}
          <select
            aria-label="Sort products"
            value={sort}
            onChange={(e) => change("sort", e.target.value)}
          >
            <option value="newest">Newest arrivals</option>
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
            <option value="popular">Most popular</option>
          </select>
        </label>
      </div>
      <div className="catalog-layout">
        <aside className="filters">{filters}</aside>
        <div>
          {loading ? (
            <Loading />
          ) : error ? (
            <ErrorBox error={error} retry={reload} />
          ) : products.length ? (
            <>
              <div className="product-grid catalog-products">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} onQuick={setQuick} />
                ))}
              </div>
              {total > 12 && (
                <div className="pagination">
                  {Array.from({ length: Math.ceil(total / 12) }, (_, i) => (
                    <button
                      className={page === i + 1 ? "active" : ""}
                      aria-label={`Page ${i + 1}`}
                      aria-current={page === i + 1 ? "page" : undefined}
                      key={i}
                      onClick={() => {
                        setPage(i + 1);
                        window.scrollTo({ top: 250, behavior: "smooth" });
                      }}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <Empty
              title={
                wishlist
                  ? "Nothing saved just yet"
                  : "No pieces match these filters"
              }
            >
              <Link className="button" to="/shop" onClick={() => setParams({})}>
                Explore all clothing
              </Link>
            </Empty>
          )}
        </div>
      </div>
      {filtersOpen && (
        <Modal
          title="Find your favorites"
          close={() => setFiltersOpen(false)}
          drawer
        >
          {filters}
          <button className="button" onClick={() => setFiltersOpen(false)}>
            Show {total} pieces
          </button>
        </Modal>
      )}
      {quick && <QuickView product={quick} close={() => setQuick(null)} />}
    </div>
  );
}
function ProductOptions({ p, close }: { p: Product; close?: () => void }) {
  const {t,language,setLanguage}=useLanguage();
  const sizeId = useId();
  const sizeRef = useRef<HTMLDivElement>(null);
  const { add, wish, wishes, settings } = useStore();
  const variants = p.variants.filter((v) => v.active);
  const [selectedColor, setColor] = useState(
      (variants.find((v) => v.stock > 0) ?? variants[0])?.color ?? "",
    ),
    [size, setSize] = useState(""),
    [q, setQ] = useState(1),
    [guide, setGuide] = useState(false),
    [zip, setZip] = useState(""),
    [delivery, setDelivery] = useState("");
  const v = variants.find((v) => v.color === selectedColor && v.size === size);
  const display =
    v ?? variants.find((v) => v.color === selectedColor) ?? variants[0];
  const [error, setError] = useState("");
  if (!display) return <Empty title="This style is unavailable" />;
  return (
    <>
      <span className="eyebrow">
        {p.category?.name ?? p.fabric} · {p.fabric}
      </span>
      <h1 className="detail-title">{p.title}</h1>
      <p className="sku">SKU: {display.sku}</p>
      <div className="detail-price">
        {money(display.price, settings?.currency)}
        {display.compareAtPrice != null &&
          display.compareAtPrice > display.price && (
            <>
              <del>{money(display.compareAtPrice, settings?.currency)}</del>
              <span>
                Save{" "}
                {Math.round((1 - display.price / display.compareAtPrice) * 100)}
                %
              </span>
            </>
          )}
      </div>
      <GstNote />
      <p className="payment-policy">
        {p.paymentPolicy === "ONLINE_ONLY"
          ? "Online payment only"
          : p.paymentPolicy === "BOTH"
            ? "Online payment or cash on delivery"
            : "Cash on delivery available"}
      </p>
      <ShareProduct product={p} />
      <div className="product-description">
        <ReactMarkdown>{p.description}</ReactMarkdown>
      </div>
      <div className="option-label">
        Color <b>{selectedColor}</b>
      </div>
      <div
        className="color-options"
        role="group"
        aria-label="Choose your color"
      >
        {[...new Set(variants.map((v) => v.color))].map((c) => (
          <button
            type="button"
            key={c}
            className={c === selectedColor ? "active" : ""}
            aria-label={c}
            aria-pressed={c === selectedColor}
            onClick={() => {
              setColor(c);
              setSize("");
              setQ(1);
              setError("");
            }}
          >
            <span>{c}</span>
            {c === selectedColor && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div className="between option-label">
        <span>Select size {size && <b>{size}</b>}</span>
        <button className="text-link" onClick={() => setGuide(true)}>
          <Ruler size={15} /> Size guide
        </button>
      </div>
      <div
        ref={sizeRef}
        id={sizeId}
        className="size-options large"
        role="group"
        aria-label="Choose your size"
        tabIndex={-1}
      >
        {["XS", "S", "M", "L", "XL", "XXL"].map((s) => {
          const variant = variants.find(
            (v) => v.color === selectedColor && v.size === s,
          );
          return (
            <button
              key={s}
              disabled={!variant || variant.stock === 0}
              aria-pressed={size === s}
              aria-label={`${s}${!variant || variant.stock === 0 ? " — unavailable" : ""}`}
              className={size === s ? "active" : ""}
              onClick={() => {
                setSize(s);
                setQ((n) => Math.min(n, variant?.stock ?? 1));
                setError("");
              }}
            >
              {s}
            </button>
          );
        })}
      </div>
      <p className="size-hint">
        Select your size above. Crossed-out sizes are unavailable.
      </p>
      {v && (
        <p role="status" className={v.stock <= 5 ? "stock-warning" : "stock"}>
          {v.stock <= 5
            ? `Only ${v.stock} left in this size`
            : "In stock · ready for your wardrobe"}
        </p>
      )}
      {error && <ErrorBox error={error} />}
      <div className="add-row">
        <span className="mobile-selection">
          {size
            ? `${selectedColor} / ${size}`
            : `${selectedColor} · Choose a size`}
        </span>
        <Quantity
          value={q}
          onChange={(n) => setQ(Math.max(1, Math.min(n, 20, v?.stock ?? 20)))}
        />
        <button
          className="button"
          onClick={() => {
            if (!v || v.stock === 0) {
              setError("Choose an available size to add this piece.");
              sizeRef.current?.scrollIntoView({
                block: "center",
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                  .matches
                  ? "auto"
                  : "smooth",
              });
              sizeRef.current?.focus({ preventScroll: true });
              return;
            }
            if (close) close();
            add(p, v, q);
          }}
        >
          <ShoppingBag size={18} /> {t(v ? 'Add to bag' : 'Choose size')}
        </button>
        <button
          className="outline icon"
          aria-label="Toggle wishlist"
          onClick={() => wish(p.id)}
        >
          <Heart
            size={18}
            fill={wishes.includes(p.id) ? "currentColor" : "none"}
          />
        </button>
      </div>
      <div className="delivery-check">
        <label htmlFor="pin">A little closer to your doorstep</label>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDelivery("Checking delivery…");
            api<{ message: string }>(`/delivery/${zip}`)
              .then((result) => setDelivery(result.message))
              .catch((e) => setDelivery(e.message));
          }}
        >
          <input
            id="pin"
            placeholder="Enter your PIN code"
            inputMode="numeric"
            pattern="[1-9][0-9]{5}"
            required
            value={zip}
            onChange={(e) => setZip(e.target.value)}
          />
          <button>
            Check <ArrowRight size={15} />
          </button>
        </form>
        {delivery && <p role="status">{delivery}</p>}
      </div>
      <div className="detail-accordions">
        {[
          [
            "Fabric & care",
            p.care ||
              `${p.fabric}. Cold gentle wash. Dry in shade. Follow the care label.`,
          ],
          [
            "Fit & model notes",
            p.modelSpecs ||
              "Use the size guide for body measurements. Contact us if you need garment-specific measurements.",
          ],
          [
            "Shipping & returns",
            `${settings?.shippingPolicy ?? ""} ${settings?.returnsPolicy ?? ""}`,
          ],
        ].map(([title, text]) => (
          <details key={title}>
            <summary>
              {title}
              <PlusIcon />
            </summary>
            <p>{text}</p>
          </details>
        ))}
      </div>
      {guide && <SizeGuide close={() => setGuide(false)} />}
    </>
  );
}
function PlusIcon() {
  return <span aria-hidden="true">+</span>;
}
function BestSellers({ onQuick }: { onQuick: (p: Product) => void }) {
  const { data } = useResource<Product[]>("/best-sellers");
  if (!data?.length) return null;
  return (
    <section className="section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">THE ONES YOU KEEP COMING BACK TO</span>
          <h2>Most loved, for a reason.</h2>
        </div>
        <Link to="/shop?sort=popular" className="text-link">
          Shop best sellers <ArrowRight size={16} />
        </Link>
      </div>
      <div className="product-grid">
        {data.map((p) => (
          <ProductCard key={p.id} product={p} onQuick={onQuick} />
        ))}
      </div>
    </section>
  );
}
function QuickView({
  product,
  close,
}: {
  product: Product;
  close: () => void;
}) {
  return (
    <Modal title="A closer look" close={close} wide>
      <div className="quick-layout">
        <ShopImage
          loading="eager"
          sizes="(max-width: 650px) 90vw, 45vw"
          src={product.images[0]}
          alt={product.title}
        />
        <div>
          <ProductOptions p={product} close={close} />
          <Link
            className="text-link"
            onClick={close}
            to={`/product/${product.id}`}
          >
            View all details <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </Modal>
  );
}
export function ProductPage() {
  const { id } = useParams();
  const { data: p, error, loading } = useResource<Product>(`/products/${id}`);
  const related = useResource<{ data: Product[] }>("/products?limit=8");
  const reviews = useResource<Review[]>(`/products/${id}/reviews`);
  const [image, setImage] = useState(0),
    [zoom, setZoom] = useState(false);
  useEffect(() => {
    setImage(0);
  }, [id]);
  if (loading) return <Loading />;
  if (error || !p) return <ErrorBox error={error || "Product not found"} />;
  return (
      <div className="section product-page">
      <div className="breadcrumb">
        <Link to="/">Home</Link> / <Link to="/shop">The collection</Link> /{" "}
        {p.title}
      </div>
      <div className="product-detail">
        <div className="gallery">
          <button
            className="main-photo"
            aria-label="Zoom product image"
            onClick={() => setZoom(true)}
          >
            <ShopImage
              loading="eager"
              fetchPriority="high"
              sizes="(max-width: 650px) 92vw, 50vw"
              src={p.images[image] || p.images[0]}
              alt={p.title}
            />
            <span>
              <ZoomIn size={20} />
            </span>
          </button>
          <div className="thumbnails">
            {p.images.map((src, i) => (
              <button
                key={i}
                className={image === i ? "active" : ""}
                aria-label={`View image ${i + 1}`}
                onClick={() => setImage(i)}
              >
                <ShopImage
                  sizes="80px"
                  src={src}
                  alt={`${p.title}, view ${i + 1}`}
                />
              </button>
            ))}
          </div>
        </div>
        <div className="product-info">
        <ProductOptions key={p.id} p={p} />
        </div>
      </div>
      <section className="product-reviews">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FROM THE WOMEN WHO WEAR IT</span>
            <h2>Love, in their words.</h2>
          </div>
          <span>{reviews.data?.length ?? 0} reviews</span>
        </div>
        {reviews.data?.length ? (
          <div className="review-cards">
            {reviews.data.map((r) => (
              <article key={r.id}>
                <Stars rating={r.rating} />
                <p>{r.text}</p>
                <b>{r.user.name}</b>
                <small>Verified purchase</small>
                <div>
                  {r.images.map((img) => (
                    <ShopImage
                      src={img}
                      key={img}
                      alt="Customer review photograph"
                    />
                  ))}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="muted">
            This piece is waiting for its first review. Share yours after your
            order arrives.
          </p>
        )}
        <ReviewForm id={p.id} saved={reviews.reload} />
      </section>
      <section>
        <div className="section-heading">
          <div>
            <span className="eyebrow">BETTER TOGETHER</span>
            <h2>Complete the look.</h2>
          </div>
          <Link className="text-link" to="/shop">
            Explore more <ArrowRight size={16} />
          </Link>
        </div>
        <div className="product-grid">
          {related.data?.data
            .filter((v) => v.id !== id)
            .slice(0, 4)
            .map((v) => (
              <ProductCard key={v.id} product={v} />
            ))}
        </div>
      </section>
      <ProductExtras product={p}/>
      {zoom && (
        <Modal title={p.title} close={() => setZoom(false)} wide>
          <div className="zoom-image">
            <ShopImage
              loading="eager"
              sizes="90vw"
              src={p.images[image]}
              alt={p.title}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
function ReviewForm({ id, saved }: { id: string; saved: () => void }) {
  const { user, toast } = useStore();
  const [open, setOpen] = useState(false),
    [text, setText] = useState(""),
    [rating, setRating] = useState(5),
    [images, setImages] = useState<string[]>([]),
    [busy, setBusy] = useState(false);
  if (!user || user.isGuest)
    return (
      <p>
        <Link className="text-link" to="/account">
          Sign in to review a delivered purchase <ArrowRight size={16} />
        </Link>
      </p>
    );
  return (
    <>
      <button className="outline" onClick={() => setOpen(!open)}>
        Write a review
      </button>
      {open && (
        <form
          className="review-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api(`/products/${id}/reviews`, {
                method: "POST",
                body: JSON.stringify({ rating, text, images }),
              });
              saved();
              setOpen(false);
              toast("Thank you for sharing your experience.");
            } catch (e) {
              toast((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Rating
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} stars
                </option>
              ))}
            </select>
          </label>
          <label>
            Your experience
            <textarea
              required
              minLength={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <label>
            Add a photo (optional)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy || images.length >= 3}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setBusy(true);
                  try {
                    setImages([...images, await upload(f)]);
                  } catch (e) {
                    toast((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }
              }}
            />
          </label>
          <p>{images.length} photos attached</p>
          <button className="button" disabled={busy}>
            Submit review
          </button>
        </form>
      )}
    </>
  );
}
export function InfoPage() {
  const { kind } = useParams();
  const { settings } = useStore();
  return (
    <div className="section info-page">
      <span className="eyebrow">{ui.brand.name}</span>
      <h1>
        {kind
          ? (
              {
                shipping: "Shipping & delivery",
                returns: "Returns & exchanges",
                privacy: "Your privacy",
              } as Record<string, string>
            )[kind] || "Store information"
          : "A wardrobe that feels like you."}
      </h1>
      {kind ? (
        <>
          <p>
            {kind === "shipping"
              ? settings?.shippingPolicy
              : kind === "returns"
                ? settings?.returnsPolicy
                : settings?.privacyPolicy}
          </p>
          <p>
            Questions?{" "}
            <a href={`mailto:${settings?.supportEmail}`}>
              {settings?.supportEmail}
            </a>
          </p>
        </>
      ) : (
        <>
          <ShopImage
            src="/images/8484138.jpg"
            alt="Thoughtfully chosen boutique clothing"
          />
          <h2>Fewer rules. More you.</h2>
          <p>
            {ui.brand.name} is built around a simple idea: getting dressed
            should feel good. Our edit brings together everyday essentials, easy
            silhouettes, and pieces for the moments that matter.
          </p>
          <p>{ui.brand.description}</p>
          <Link to="/shop" className="button">
            Find your favorites <ArrowUpRight size={18} />
          </Link>
        </>
      )}
    </div>
  );
}
