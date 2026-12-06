import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight, Bell, Bot, ChevronDown, CircleUserRound,
  Clock3, Coffee, CreditCard, Heart, Home, IndianRupee, MapPin,
  Menu, Plus, Settings,
  ShoppingBag, Sparkles, Users, UtensilsCrossed, WalletCards,
  X, Check, Bike, ChevronRight, Leaf, Star,
} from 'lucide-react'
import './App.css'

type View = 'home' | 'budgeter' | 'wallet' | 'hostel' | 'drops' | 'mess' | 'cart' | 'tracking' | 'profile'

type Food = {
  id: number
  name: string
  restaurant: string
  cuisine: string
  price: number
  rating: number
  time: number
  image: string
  veg: boolean
  spicy: boolean
  reason: string
}

const foods: Food[] = [
  { id: 1, name: 'Paneer Tikka Roll', restaurant: 'The Rolling Pin', cuisine: 'North Indian', price: 129, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, reason: 'Fits your ₹150 budget and packs a spicy, filling punch' },
  { id: 2, name: 'Loaded Masala Maggi', restaurant: 'Noodle Nest', cuisine: 'Street Food', price: 89, rating: 4.4, time: 18, image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, reason: 'Best value: quick, comforting and ₹61 left in your budget' },
  { id: 3, name: 'Chicken Keema Pav', restaurant: 'Bombay Bites', cuisine: 'Maharashtrian', price: 149, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: false, spicy: true, reason: 'High-protein dinner with a little room left in your wallet' },
  { id: 4, name: 'Rajma Rice Bowl', restaurant: 'Daawat Daily', cuisine: 'North Indian', price: 119, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, reason: 'Mess-style comfort with fresher ingredients and no breakup from your budget' },
  { id: 5, name: 'Peri Peri Chicken Bowl', restaurant: 'Campus Grill', cuisine: 'Continental', price: 189, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: false, spicy: true, reason: 'Protein-rich and highly rated for late study sessions' },
]

const navItems: { id: View; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'budgeter', label: 'AI Food Budgeter', icon: Sparkles },
  { id: 'wallet', label: 'My Wallet', icon: WalletCards },
  { id: 'hostel', label: 'Hostel Hours', icon: Clock3 },
  { id: 'drops', label: 'Campus Drops', icon: Users },
  { id: 'mess', label: 'Mess Escape', icon: UtensilsCrossed },
]

function App() {
  const [view, setView] = useState<View>('home')
  const [cart, setCart] = useState<Food[]>([])
  const [toast, setToast] = useState('')
  const [joinedDrop, setJoinedDrop] = useState(false)
  const [budget, setBudget] = useState(3000)
  const [mobileMenu, setMobileMenu] = useState(false)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2400)
    return () => window.clearTimeout(timer)
  }, [toast])

  const navigate = (next: View) => {
    setView(next)
    setMobileMenu(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const addToCart = (food: Food) => {
    setCart((items) => [...items, food])
    setToast(`${food.name} added to cart`)
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.price, 0)

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('home')} aria-label="Go to home">
          <div className="brand-mark"><UtensilsCrossed size={20} /></div>
          <div><strong>Campus Mode</strong><span>KuchKhaaye</span></div>
        </button>
        <nav className="side-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => navigate(item.id)}>
              <item.icon size={20} /><span>{item.label}</span>
              {item.id === 'budgeter' && <span className="ai-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={() => navigate('profile')} className={view === 'profile' ? 'active' : ''}>
            <CircleUserRound size={20} /><span>Profile</span>
          </button>
          <button><Settings size={20} /><span>Settings</span></button>
        </div>
      </aside>

      {mobileMenu && (
        <div className="mobile-drawer" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="drawer-head"><strong>Campus Mode</strong><button onClick={() => setMobileMenu(false)} aria-label="Close menu"><X /></button></div>
          {navItems.map((item) => (
            <button key={item.id} onClick={() => navigate(item.id)}><item.icon size={20} />{item.label}</button>
          ))}
        </div>
      )}

      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu /></button>
          <button className="location" onClick={() => setToast('Demo campus: Northstar University')}>
            <div className="location-icon"><MapPin size={17} /></div>
            <div><span>Delivering to</span><strong>Northstar University · Block C <ChevronDown size={14} /></strong></div>
          </button>
          <div className="top-actions">
            <button className="icon-button" aria-label="Notifications" onClick={() => setToast('You’re all caught up')}><Bell size={20} /></button>
            <button className="cart-button" onClick={() => navigate('cart')}><ShoppingBag size={19} /><span>Cart</span>{cart.length > 0 && <b>{cart.length}</b>}</button>
            <button className="avatar" onClick={() => navigate('profile')} aria-label="Open profile">AT</button>
          </div>
        </header>

        <div className="content">
          {view === 'home' && <HomeView navigate={navigate} budget={budget} addToCart={addToCart} />}
          {view === 'budgeter' && <BudgeterView navigate={navigate} addToCart={addToCart} />}
          {view === 'wallet' && <WalletView budget={budget} setBudget={setBudget} navigate={navigate} />}
          {view === 'hostel' && <HostelView addToCart={addToCart} navigate={navigate} />}
          {view === 'drops' && <DropsView joined={joinedDrop} setJoined={setJoinedDrop} navigate={navigate} />}
          {view === 'mess' && <MessView navigate={navigate} addToCart={addToCart} />}
          {view === 'cart' && <CartView cart={cart} setCart={setCart} total={cartTotal} navigate={navigate} />}
          {view === 'tracking' && <TrackingView navigate={navigate} />}
          {view === 'profile' && <ProfileView />}
        </div>
      </main>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navItems.slice(0, 5).map((item) => (
          <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => navigate(item.id)}>
            <item.icon size={21} /><span>{item.id === 'budgeter' ? 'AI' : item.label.split(' ')[0]}</span>
          </button>
        ))}
      </nav>
      {toast && <div className="toast"><Check size={17} />{toast}</div>}
    </div>
  )
}

function PageHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1></div>{action}</div>
}

function HomeView({ navigate, budget, addToCart }: { navigate: (v: View) => void; budget: number; addToCart: (f: Food) => void }) {
  return (
    <>
      <section className="hero-card">
        <div className="hero-copy">
          <span className="demo-pill"><Sparkles size={13} /> Campus smart picks</span>
          <h1>Hungry on a budget?</h1>
          <p>Tell us what you have. We’ll find food that fits your wallet and your campus schedule.</p>
          <button className="primary-button" onClick={() => navigate('budgeter')}>Find my meal <ArrowRight size={18} /></button>
        </div>
        <div className="hero-visual">
          <div className="hero-bowl"><img src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=90" alt="Fresh student meal" /></div>
          <div className="floating-budget"><span>Monthly left</span><strong>₹{(budget - 1840).toLocaleString('en-IN')}</strong></div>
        </div>
      </section>

      <section className="quick-actions">
        <button onClick={() => navigate('budgeter')}><span className="quick-icon orange"><Sparkles /></span><span><strong>AI Food Budgeter</strong><small>Find a match in seconds</small></span><ChevronRight /></button>
        <button onClick={() => navigate('drops')}><span className="quick-icon purple"><Users /></span><span><strong>Campus Drops</strong><small>3 drops near Block C</small></span><ChevronRight /></button>
        <button onClick={() => navigate('mess')}><span className="quick-icon green"><UtensilsCrossed /></span><span><strong>Mess Escape</strong><small>Fresh alternatives today</small></span><ChevronRight /></button>
      </section>

      <section>
        <PageHeading eyebrow="Made for your campus" title="Popular right now" action={<button className="text-button" onClick={() => navigate('hostel')}>View all <ArrowRight size={16} /></button>} />
        <div className="food-grid">
          {foods.slice(0, 4).map((food) => <FoodCard key={food.id} food={food} addToCart={addToCart} />)}
        </div>
      </section>
    </>
  )
}

function FoodCard({ food, addToCart, compact = false }: { food: Food; addToCart: (f: Food) => void; compact?: boolean }) {
  return (
    <article className={`food-card ${compact ? 'compact' : ''}`}>
      <div className="food-image">
        <img src={food.image} alt={food.name} />
        <button className="heart-button" aria-label={`Save ${food.name}`}><Heart size={17} /></button>
        {food.veg && <span className="veg-tag"><Leaf size={12} /> Veg</span>}
      </div>
      <div className="food-info">
        <div className="food-title"><h3>{food.name}</h3><span className="rating"><Star size={12} fill="currentColor" />{food.rating}</span></div>
        <p>{food.restaurant} · {food.cuisine}</p>
        <div className="food-meta"><strong>₹{food.price}</strong><span><Clock3 size={14} />{food.time} min</span></div>
        <button className="add-button" onClick={() => addToCart(food)}><Plus size={16} /> Add</button>
      </div>
    </article>
  )
}

function BudgeterView({ addToCart }: { navigate: (v: View) => void; addToCart: (f: Food) => void }) {
  const [prompt, setPrompt] = useState('I’m hungry, have ₹150 and want something spicy')
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [budget, setBudget] = useState(150)

  const results = useMemo(() => {
    if (!searched) return foods.slice(0, 3)
    const wantsVeg = prompt.toLowerCase().includes('veg')
    return foods
      .filter((food) => food.price <= budget)
      .filter((food) => !wantsVeg || food.veg)
      .filter((food) => !prompt.toLowerCase().includes('spicy') || food.spicy)
      .slice(0, 3)
  }, [searched, budget, prompt])

  const submit = () => {
    setLoading(true)
    setSearched(false)
    window.setTimeout(() => {
      const detected = prompt.match(/₹?\s*(\d+)/)?.[1]
      if (detected) setBudget(Number(detected))
      setLoading(false)
      setSearched(true)
    }, 850)
  }

  const promptChips = ['₹150 · spicy', 'Veg under ₹120', '₹250 for two', 'Hungry in 30 min']

  return (
    <>
      <PageHeading eyebrow="Deterministic demo AI" title="AI Food Budgeter" action={<span className="demo-label">Demo mode</span>} />
      <div className="budgeter-layout">
        <section className="chat-panel">
          <div className="chat-heading"><div className="bot-avatar"><Bot /></div><div><strong>Khaaye AI</strong><span><i /> Ready to help</span></div></div>
          <div className="chat-body">
            <div className="user-message">{prompt}</div>
            {searched && <div className="assistant-message"><div className="mini-bot"><Sparkles size={14} /></div><div><strong>I found these for you</strong><p>Using your ₹{budget} budget, vegetarian preference and spice craving.</p></div></div>}
          </div>
          <div className="prompt-area">
            <div className="prompt-chips">{promptChips.map((chip) => <button key={chip} onClick={() => setPrompt(chip)}>{chip}</button>)}</div>
            <div className="prompt-box"><input value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="What are you craving?" /><button onClick={submit} aria-label="Send"><ArrowRight /></button></div>
          </div>
        </section>
        <section className="recommendations">
          <div className="result-heading"><div><span>Best matches</span><strong>{loading ? 'Finding food…' : `${results.length} recommendations`}</strong></div><button className="filter-button"><Menu size={15} /> Filters</button></div>
          {loading ? (
            <div className="loading-list">{[1,2,3].map((n) => <div className="skeleton" key={n}><div /><span /><span /></div>)}</div>
          ) : (
            <div className="recommendation-list">
              {results.map((food, index) => (
                <article className="recommendation" key={food.id}>
                  <div className="rank">{index + 1}</div>
                  <img src={food.image} alt={food.name} />
                  <div className="recommendation-copy"><div><h3>{food.name}</h3><strong>₹{food.price}</strong></div><p>{food.restaurant} · <Star size={12} fill="currentColor" /> {food.rating}</p><div className="match-reason"><Sparkles size={13} />{food.reason}</div><div className="rec-footer"><span><Clock3 size={13} />{food.time} min</span><b>₹{budget - food.price} left</b></div></div>
                  <button className="round-add" onClick={() => addToCart(food)} aria-label={`Add ${food.name}`}><Plus /></button>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

function WalletView({ budget, setBudget, navigate }: { budget: number; setBudget: (n: number) => void; navigate: (v: View) => void }) {
  const spent = 1840
  const remaining = budget - spent
  const percentage = Math.min(100, Math.round((spent / budget) * 100))
  return (
    <>
      <PageHeading eyebrow="October overview" title="My Student Wallet" action={<button className="outline-button" onClick={() => setBudget(budget === 3000 ? 3500 : 3000)}><CreditCard size={17} />Edit budget</button>} />
      <div className="wallet-layout">
        <section className="wallet-card">
          <div className="wallet-card-top"><div><span>Available this month</span><strong>₹{remaining.toLocaleString('en-IN')}</strong></div><div className="wallet-icon"><IndianRupee /></div></div>
          <div className="progress-track"><div style={{ width: `${percentage}%` }} /></div>
          <div className="wallet-stats"><div><span>Monthly budget</span><strong>₹{budget.toLocaleString('en-IN')}</strong></div><div><span>Spent</span><strong>₹{spent.toLocaleString('en-IN')}</strong></div><div><span>Daily average</span><strong>₹61</strong></div></div>
        </section>
        <section className="spending-chart">
          <div className="chart-head"><div><span>Weekly spending</span><strong>₹920 this week</strong></div><span className="good-change">12% less</span></div>
          <div className="bar-chart">
            {[58,82,46,76,64,88,52].map((height, i) => <div key={i}><div className={i === 5 ? 'peak' : ''} style={{ height: `${height}%` }} /><span>{['M','T','W','T','F','S','S'][i]}</span></div>)}
          </div>
        </section>
      </div>
      <div className="wallet-bottom">
        <section className="insights-card"><PageHeading title="Smart insights" /><div className="insight"><div className="insight-icon"><Sparkles /></div><div><strong>You’re on track</strong><p>At your current pace, you’ll have ₹280 left by month-end.</p></div></div><div className="insight"><div className="insight-icon green"><Coffee /></div><div><strong>Your biggest category</strong><p>Lunch makes up 38% of monthly food spending.</p></div></div></section>
        <section className="transactions"><div className="section-line"><strong>Recent demo orders</strong><button onClick={() => navigate('cart')}>View cart</button></div>{[
          ['Pasta & paneer bowl','Today · Daawat Daily','₹229'],
          ['Masala chai + bun','Yesterday · Chai Adda','₹89'],
          ['Rajma rice','Oct 12 · North Mess','₹119'],
        ].map((row) => <div className="transaction" key={row[0]}><div className="transaction-icon"><ShoppingBag /></div><div><strong>{row[0]}</strong><span>{row[1]} · Demo</span></div><b>{row[2]}</b></div>)}</section>
      </div>
    </>
  )
}

function HostelView({ addToCart }: { addToCart: (f: Food) => void; navigate: (v: View) => void }) {
  const [period, setPeriod] = useState('Lunch Break')
  const periods = ['Breakfast Rush','Lunch Break','Evening Chai','Dinner Time','Midnight Cravings']
  return (
    <>
      <PageHeading eyebrow="Northstar University · simulated availability" title="Hostel Hours" action={<button className="outline-button"><MapPin size={16} />Within 1.5 km</button>} />
      <div className="period-tabs">
        {periods.map((p) => (
          <button key={p} className={period === p ? 'active' : ''} onClick={() => setPeriod(p)}>
            {(p === 'Breakfast Rush' || p === 'Evening Chai') ? <Coffee size={16} /> : <UtensilsCrossed size={16} />}
            {p}
          </button>
        ))}
      </div>
      <section className="availability-banner"><div><Clock3 /><span><strong>{period} picks</strong><small>Simulated availability for Block C</small></span></div><b>12 places</b></section>
      <div className="hostel-grid">{foods.slice(0, 4).map((food) => <FoodCard key={food.id} food={food} addToCart={addToCart} />)}</div>
    </>
  )
}

function DropsView({ joined, setJoined, navigate }: { joined: boolean; setJoined: (v: boolean) => void; navigate: (v: View) => void }) {
  return (
    <>
      <PageHeading eyebrow="Simulated group ordering" title="Campus Drops" action={<button className="primary-button" onClick={() => setJoined(!joined)}>{joined ? 'Leave drop' : 'Join Block C Drop'}<Users size={17} /></button>} />
      <div className="drops-layout">
        <section className="drop-feature">
          <div className="drop-image"><img src="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1000&q=85" alt="Campus dinner drop" /><span><Users size={15} /> {joined ? 18 : 17} students joined</span></div>
          <div className="drop-copy"><div><span className="live-pill">Closing in 18:42</span><h2>Block C Dinner Drop</h2></div><div className="drop-detail"><MapPin /><span><small>Destination</small><strong>Hostel Block C, Northstar</strong></span></div><div className="drop-detail"><Clock3 /><span><small>Delivery window</small><strong>8:30–8:45 PM</strong></span></div><div className="drop-progress"><div><strong>{joined ? '18' : '17'} / 20 students</strong><span>Potential saving ₹25</span></div><div className="progress-track"><div style={{ width: joined ? '90%' : '85%' }} /></div></div></div>
        </section>
        <aside className="drop-status">
          <h3>Your drop status</h3>
          <div className={`status-card ${joined ? 'joined' : ''}`}><div className="status-icon">{joined ? <Check /> : <Users />}</div><div><strong>{joined ? 'You’re in!' : 'Not joined yet'}</strong><span>{joined ? 'Block C Dinner Drop' : 'Join to unlock group savings'}</span></div></div>
          {joined && <button className="primary-button full" onClick={() => navigate('cart')}>Add items to drop <ArrowRight size={17} /></button>}
          <div className="drop-disclaimer">Demo-only simulation. Savings and batching are not actual Swiggy capabilities.</div>
        </aside>
      </div>
    </>
  )
}

function MessView({ navigate, addToCart }: { navigate: (v: View) => void; addToCart: (f: Food) => void }) {
  const [messFilter, setMessFilter] = useState('All')
  const filtered = messFilter === 'Veg' ? foods.filter((f) => f.veg) : messFilter === 'Non-veg' ? foods.filter((f) => !f.veg) : foods
  return (
    <>
      <PageHeading eyebrow="Today’s mess: Rajma, rice and jeera aloo" title="Mess Escape" action={<button className="outline-button" onClick={() => navigate('hostel')}><MapPin size={16} />Nearby</button>} />
      <section className="mess-escape-banner"><div className="mess-bowl"><img src="https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=700&q=85" alt="Mess escape meal" /></div><div><span>Rajma again?</span><h2>We’ve got a fresher plan.</h2><p>Same budget, better variety. Alternatives under ₹199.</p></div><button className="primary-button">Show alternatives <ArrowRight size={17} /></button></section>
      <div className="mess-controls"><div className="period-tabs"><button className={messFilter === 'All' ? 'active' : ''} onClick={() => setMessFilter('All')}>All</button><button className={messFilter === 'Veg' ? 'active' : ''} onClick={() => setMessFilter('Veg')}>Vegetarian</button><button className={messFilter === 'Non-veg' ? 'active' : ''} onClick={() => setMessFilter('Non-veg')}>Non-vegetarian</button></div><div className="price-filters"><button>Under ₹99</button><button>Under ₹149</button><button>Under ₹199</button></div></div>
      <div className="hostel-grid">{filtered.map((food) => <FoodCard key={food.id} food={food} addToCart={addToCart} />)}</div>
    </>
  )
}

function CartView({ cart, setCart, total, navigate }: { cart: Food[]; setCart: (f: Food[]) => void; total: number; navigate: (v: View) => void }) {
  const [checked, setChecked] = useState(false)
  if (cart.length === 0) return <section className="empty-cart"><div><ShoppingBag /></div><h1>Your cart is hungry</h1><p>Add something from the Campus Mode menu.</p><button className="primary-button" onClick={() => navigate('budgeter')}>Explore meals <ArrowRight size={17} /></button></section>
  const checkout = () => { setChecked(true); setCart([]); window.setTimeout(() => navigate('tracking'), 1200) }
  return (
    <>
      <PageHeading eyebrow="Demo checkout" title="Your cart" />
      {checked ? <section className="checkout-success"><div><Check /></div><h2>Simulated order confirmed</h2><p>No payment was taken.</p></section> : (
        <div className="cart-layout"><section className="cart-items">{cart.map((item, i) => <article className="cart-item" key={`${item.id}-${i}`}><img src={item.image} alt={item.name} /><div><strong>{item.name}</strong><span>{item.restaurant}</span></div><b>₹{item.price}</b><button onClick={() => setCart(cart.filter((_, index) => index !== i))}><X /></button></article>)}</section><aside className="bill-card"><h3>Bill summary</h3><div><span>Items total</span><strong>₹{total}</strong></div><div><span>Demo delivery</span><strong>₹20</strong></div><div className="bill-total"><span>Total</span><strong>₹{total + 20}</strong></div><button className="primary-button full" onClick={checkout}>Place simulated order <ArrowRight size={17} /></button><p>No real payment will be processed.</p></aside></div>
      )}
    </>
  )
}

function TrackingView({ navigate }: { navigate: (v: View) => void }) {
  return <><PageHeading eyebrow="Simulated order" title="Order on the way" /><section className="tracking-card"><div className="tracking-map"><MapPin /><div className="route-line" /><Bike /></div><div className="tracking-status"><span>Arriving in 24 minutes</span><h2>Partner is preparing your order</h2><div className="tracking-steps"><div className="done"><b><Check /></b><span>Confirmed</span></div><div className="done"><b><Check /></b><span>Preparing</span></div><div><b>3</b><span>On the way</span></div><div><b>4</b><span>Delivered</span></div></div><button className="outline-button" onClick={() => navigate('home')}>Back to home</button></div></section></>
}

function ProfileView() {
  return <><PageHeading eyebrow="Northstar University" title="My profile" /><section className="profile-card"><div className="profile-avatar">AT</div><div><h2>Ananya Tyagi</h2><p>ananya@northstar.edu</p></div></section><div className="profile-grid"><section><h3>Campus</h3><p><MapPin size={16} /> Block C, Northstar University</p></section><section><h3>Dietary preference</h3><p><Leaf size={16} /> Vegetarian</p></section><section><h3>Monthly budget</h3><p><WalletCards size={16} /> ₹3,000</p></section></div></>
}

export default App
