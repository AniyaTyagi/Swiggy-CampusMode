import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  ArrowRight, ArrowUpDown, Bell, Bot, ChevronDown, CircleUserRound, ClipboardList,
  Clock3, Coffee, CreditCard, Heart, Home, IndianRupee, MapPin,
  Menu, Plus, Search, Settings, SlidersHorizontal, Tag,
  ShoppingBag, Sparkles, Users, UtensilsCrossed, WalletCards,
  X, Check, ChevronRight, Leaf, Star,
} from 'lucide-react'
import './App.css'
import { parsePrompt } from './lib/promptParser'
import { firstRelation } from './lib/relations'
import { disconnectSwiggy, finishSwiggyConnect, getSwiggyStatus, isSwiggySignInPending, readSwiggyReturn, startSwiggyConnect, type SwiggyStatus } from './lib/swiggyLive'
import { demoFoods, fetchCatalog, fetchRemoteCart, fetchRestaurantCuisines, fetchRestaurantDiscovery, placeOrder, recommendFoods, RESTAURANT_PAGE_SIZE, syncRemoteCart, type Food, type FoodCustomization, type RestaurantDiscoveryFilters, type RestaurantDiscoveryRestaurant } from './lib/catalog'
import { calculateCartSubtotal, getFoodUnitPrice } from './lib/cart'
import { configError, isSupabaseConfigured, supabase } from './lib/supabase'

type View = 'home' | 'restaurant' | 'budgeter' | 'wallet' | 'hostel' | 'drops' | 'mess' | 'cart' | 'tracking' | 'orders' | 'profile' | 'notifications' | 'auth'
type NotificationRow = { id: string; title: string; body: string; read_at: string | null; created_at: string }
type PastOrderLine = { menu_item_id: string | null; quantity: number; customizations: unknown }
const appStartedAt = new Date()

const navItems: { id: View; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'budgeter', label: 'AI Food Budgeter', icon: Sparkles },
  { id: 'wallet', label: 'Spending Tracker', icon: WalletCards },
  { id: 'hostel', label: 'Hostel Hours', icon: Clock3 },
  { id: 'drops', label: 'Campus Drops', icon: Users },
  { id: 'mess', label: 'Mess Escape', icon: UtensilsCrossed },
]

function App() {
  const routerNavigate = useNavigate()
  const queryClient = useQueryClient()
  const location = useLocation()
  const segments = location.pathname.split('/').filter(Boolean)
  const routeView = (segments[0] || 'home') as View
  const view: View = segments[0] === 'restaurants' ? 'restaurant' : ['home','budgeter','wallet','hostel','drops','mess','cart','tracking','orders','profile','notifications','auth'].includes(routeView) ? routeView : 'home'
  const restaurantId = view === 'restaurant' ? segments[1] : undefined
  const [cart, setCart] = useState<Food[]>(() => {
    try { return JSON.parse(localStorage.getItem('kuchkhaaye.cart') ?? '[]') as Food[] }
    catch { return [] }
  })
  const [toast, setToast] = useState('')
  const [budget, setBudget] = useState(() => Number(localStorage.getItem('kuchkhaaye.monthlyBudget')) || 3000)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [remoteCartOwnerId, setRemoteCartOwnerId] = useState<string | null>(null)
  const [lastOrderId, setLastOrderId] = useState<string | null>(() => localStorage.getItem('kuchkhaaye.lastOrderId'))
  const catalogNeeded = ['restaurant', 'budgeter', 'hostel', 'mess', 'orders'].includes(view)
  const catalogQuery = useQuery({ queryKey: ['catalog'], queryFn: fetchCatalog, staleTime: 60_000, enabled: catalogNeeded, initialData: isSupabaseConfigured ? undefined : demoFoods })
  const foods = catalogQuery.data ?? (isSupabaseConfigured ? [] : demoFoods)
  const userId = user?.id
  const remoteCartReady = !isSupabaseConfigured || Boolean(userId && remoteCartOwnerId === userId)
  const notificationsQuery = useQuery({
    queryKey: ['notifications', userId],
    enabled: Boolean(userId && supabase),
    queryFn: async () => {
      if (!userId || !supabase) return []
      const { data, error } = await supabase.from('notifications')
        .select('id,title,body,read_at,created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw new Error(`Could not load notifications: ${error.message}`)
      return (data ?? []) as NotificationRow[]
    },
  })
  const deliveryLocationQuery = useQuery({
    queryKey: ['delivery-location', userId],
    enabled: Boolean(userId && supabase),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      if (!userId || !supabase) return null
      const { data, error } = await supabase.from('profiles')
        .select('room,campus:campuses(name),hostel:hostels(name)')
        .eq('id', userId)
        .single()
      if (error) throw new Error(`Could not load your campus location: ${error.message}`)
      return {
        room: data.room,
        campus: firstRelation(data.campus),
        hostel: firstRelation(data.hostel),
      }
    },
  })
  const unreadNotificationCount = (notificationsQuery.data ?? []).filter((item) => !item.read_at).length
  const deliveryLocation = !isSupabaseConfigured
    ? 'Bennett University · D Block'
    : deliveryLocationQuery.data
      ? [deliveryLocationQuery.data.campus?.name ?? 'Choose campus', deliveryLocationQuery.data.hostel?.name, deliveryLocationQuery.data.room].filter(Boolean).join(' · ')
      : deliveryLocationQuery.isLoading
        ? 'Loading your campus…'
        : user ? 'Set your campus and hostel' : 'Sign in to choose your campus'

  useEffect(() => {
    if (!supabase) return
    const channel = supabase.channel('restaurant-catalog-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurants' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['catalog'] })
        void queryClient.invalidateQueries({ queryKey: ['restaurant-discovery'] })
        void queryClient.invalidateQueries({ queryKey: ['discovery-cuisines'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['catalog'] })
        void queryClient.invalidateQueries({ queryKey: ['restaurant-discovery'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_categories' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['restaurant-discovery'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'item_customizations' }, () => {
        void queryClient.invalidateQueries({ queryKey: ['catalog'] })
      })
      .subscribe()
    return () => { void supabase?.removeChannel(channel) }
  }, [queryClient])

  useEffect(() => {
    if (!supabase || !userId) return
    const channel = supabase.channel(`notifications-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => {
        void queryClient.invalidateQueries({ queryKey: ['notifications', userId] })
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') setToast('Live notification updates are unavailable.')
      })
    return () => { void supabase?.removeChannel(channel) }
  }, [queryClient, userId])

  useEffect(() => {
    localStorage.setItem('kuchkhaaye.cart', JSON.stringify(cart))
  }, [cart])

  useEffect(() => {
    localStorage.setItem('kuchkhaaye.monthlyBudget', String(budget))
  }, [budget])

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return
    let active = true
    void fetchRemoteCart().then((items) => {
      if (!active) return
      if (items.length) setCart(items)
      setRemoteCartOwnerId(userId)
    }).catch((reason: unknown) => {
      if (active) setToast(reason instanceof Error ? reason.message : 'Could not load your saved cart.')
    })
    return () => { active = false }
  }, [userId])

  useEffect(() => {
    if (!isSupabaseConfigured || !userId || !remoteCartReady) return
    const timer = window.setTimeout(() => {
      void syncRemoteCart(cart).catch((reason: unknown) => setToast(reason instanceof Error ? reason.message : 'Could not save your cart.'))
    }, 500)
    return () => window.clearTimeout(timer)
  }, [cart, remoteCartReady, userId])

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.auth.getUser().then(({ data, error }) => {
      if (error) setToast(`Could not check sign-in: ${error.message}`)
      if (active) setUser(data.user)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2400)
    return () => window.clearTimeout(timer)
  }, [toast])

  const navigate = (next: View) => {
    routerNavigate(next === 'home' ? '/' : `/${next}`)
    setMobileMenu(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const markNotificationsRead = async (id?: string) => {
    if (!supabase || !userId) return
    let update = supabase.from('notifications').update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null)
    if (id) update = update.eq('id', id)
    const { error } = await update
    if (error) {
      setToast(`Could not update notification: ${error.message}`)
      return
    }
    await queryClient.invalidateQueries({ queryKey: ['notifications', userId] })
  }

  const addToCart = (food: Food, selectedCustomizations: FoodCustomization[] = []) => {
    if (food.source === 'swiggy') return // live Swiggy dishes are read-only; they can never enter our cart or orders
    const selectedIds = new Set([
      ...selectedCustomizations.map((item) => item.id),
      ...(food.customizations ?? []).filter((item) => item.required).map((item) => item.id),
    ])
    const selected = (food.customizations ?? []).filter((item) => selectedIds.has(item.id))
    setCart((items) => [...items, { ...food, selectedCustomizations: selected }])
    const addOnTotal = selected.reduce((sum, item) => sum + item.additionalPrice, 0)
    setToast(`${food.name}${addOnTotal ? ` with add-ons (+₹${addOnTotal})` : ''} added to cart`)
  }

  const reorderItems = (lines: PastOrderLine[]) => {
    let skippedUnavailable = false
    const restored = lines.flatMap((line) => {
      const food = foods.find((item) => item.id === line.menu_item_id)
      if (!food?.available) {
        skippedUnavailable = true
        return []
      }
      const selectedIds = getCustomizationIds(line.customizations)
      const selectedCustomizations = (food.customizations ?? []).filter((item) => selectedIds.includes(item.id) || item.required)
      return Array.from({ length: line.quantity }, () => ({ ...food, selectedCustomizations }))
    })
    if (restored.length === 0) {
      setToast('Those menu items are no longer available to reorder.')
      return
    }
    if (cart.some((item) => item.restaurant !== restored[0].restaurant)) {
      setToast('Clear your current cart before reordering from a different restaurant.')
      return
    }
    setCart((items) => [...items, ...restored])
    setToast(skippedUnavailable ? 'Available items added; unavailable items were skipped.' : 'Previous order added to your cart.')
    navigate('cart')
  }

  const cartTotal = calculateCartSubtotal(cart)

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('home')} aria-label="Go to home">
          <div className="brand-mark"><UtensilsCrossed size={20} /></div>
          <div><strong>KuchKhaaye</strong><span>Campus Mode</span></div>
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
          <button onClick={() => navigate('profile')}><Settings size={20} /><span>Settings</span></button>
        </div>
      </aside>

      {mobileMenu && (
        <div className="mobile-drawer" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="drawer-head"><strong>Campus Mode</strong><button onClick={() => setMobileMenu(false)} aria-label="Close menu"><X /></button></div>
          <button onClick={() => navigate('orders')}><ClipboardList size={20} />Orders</button>
          {navItems.map((item) => (
            <button key={item.id} onClick={() => navigate(item.id)}><item.icon size={20} />{item.label}</button>
          ))}
        </div>
      )}

      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu /></button>
          {isSupabaseConfigured
            ? <button className="location" aria-label="Change delivery campus or hostel" onClick={() => navigate(user ? 'profile' : 'auth')}>
              <div className="location-icon"><MapPin size={17} /></div>
              <div><span>Delivering to</span><strong>{deliveryLocation} <ChevronDown size={14} /></strong></div>
            </button>
            : <div className="location" aria-label="Fictional demo delivery campus">
              <div className="location-icon"><MapPin size={17} /></div>
              <div><span>Delivering to</span><strong>{deliveryLocation}</strong></div>
            </div>}
          <div className="top-actions">
            <button className="top-quick-link" onClick={() => {
              if (view !== 'home') navigate('home')
              window.setTimeout(() => document.getElementById('discovery-search-input')?.focus(), 0)
            }}><Search size={16} /><span>Search</span></button>
            <button className="top-quick-link" onClick={() => navigate('orders')}><ClipboardList size={16} /><span>Orders</span></button>
            <button className="top-quick-link campus-mode-link" onClick={() => navigate('budgeter')}><Sparkles size={16} /><span>Campus Mode</span></button>
            <button className="icon-button notification-button" aria-label={`Notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ''}`} onClick={() => navigate('notifications')}>
              <Bell size={20} />{unreadNotificationCount > 0 && <span className="notification-count">{unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}</span>}
            </button>
            <button className="cart-button" aria-label={`Open cart${cart.length ? `, ${cart.length} items` : ''}`} onClick={() => navigate('cart')}><ShoppingBag size={19} /><span>Cart</span>{cart.length > 0 && <b>{cart.length}</b>}</button>
            {user
              ? <button className="avatar" onClick={() => navigate('profile')} aria-label="Open profile">{(user.user_metadata.full_name as string | undefined)?.slice(0, 2).toUpperCase() || 'KK'}</button>
              : <button className="sign-in-button" onClick={() => navigate('auth')}>Sign in</button>}
          </div>
        </header>

        <div className="content">
          {configError && <div className="backend-alert" role="alert">Configuration error: {configError}</div>}
          {!isSupabaseConfigured && !configError && <div className="demo-banner">Local demo mode · sample menus and checkout are simulated; no live restaurant, payment, or tracking integrations are connected.</div>}
          {catalogNeeded && catalogQuery.isError && <div className="backend-alert" role="alert">{catalogQuery.error.message} Check the Supabase migrations and network configuration.</div>}
          {deliveryLocationQuery.isError && <div className="backend-alert" role="alert">{deliveryLocationQuery.error.message}</div>}
          {view === 'home' && <HomeView navigate={navigate} budget={budget} foods={foods} deliveryLocation={deliveryLocation} openRestaurant={(id) => routerNavigate(`/restaurants/${encodeURIComponent(id)}`)} onApplyOffer={() => {
            localStorage.setItem('kuchkhaaye.pendingCoupon', 'CAMPUS10')
            if (cart.length) navigate('cart')
            else {
              setToast('CAMPUS10 saved · add meals worth ₹149 to use it')
              document.getElementById('restaurants')?.scrollIntoView({ behavior: 'smooth' })
            }
          }} />}
          {view === 'restaurant' && <RestaurantDetailView restaurantId={restaurantId} foods={foods} cart={cart} addToCart={addToCart} removeFromCart={(id) => {
            const index = cart.findIndex((item) => item.id === id)
            if (index >= 0) setCart(cart.filter((_, itemIndex) => itemIndex !== index))
          }} onApplyOffer={() => {
            localStorage.setItem('kuchkhaaye.pendingCoupon', 'CAMPUS10')
            if (cart.length) navigate('cart')
            else setToast('CAMPUS10 saved · add meals worth ₹149 to use it')
          }} navigate={navigate} />}
          {view === 'budgeter' && <BudgeterView navigate={navigate} addToCart={addToCart} foods={foods} />}
          {view === 'wallet' && <WalletView budget={budget} setBudget={setBudget} navigate={navigate} user={user} />}
          {view === 'hostel' && <HostelView addToCart={addToCart} navigate={navigate} foods={foods} />}
          {view === 'drops' && <DropsView navigate={navigate} user={user} />}
          {view === 'mess' && <MessView navigate={navigate} addToCart={addToCart} foods={foods} user={user} />}
          {view === 'cart' && <CartView cart={cart} setCart={setCart} total={cartTotal} navigate={navigate} user={user} onOrderPlaced={(id) => {
            setLastOrderId(id)
            localStorage.setItem('kuchkhaaye.lastOrderId', id)
          }} />}
          {view === 'tracking' && <TrackingView navigate={navigate} orderId={lastOrderId} />}
          {view === 'orders' && <OrderHistoryView navigate={navigate} user={user} onReorder={reorderItems} onSelect={(id) => {
            setLastOrderId(id)
            localStorage.setItem('kuchkhaaye.lastOrderId', id)
            navigate('tracking')
          }} />}
          {view === 'profile' && <ProfileView user={user} navigate={navigate} onLocationUpdated={() => queryClient.invalidateQueries({ queryKey: ['delivery-location', userId] })} signOut={async () => {
            if (!supabase) return
            const { error } = await supabase.auth.signOut()
            if (error) setToast(`Sign out failed: ${error.message}`)
            else navigate('home')
          }} />}
          {view === 'notifications' && <NotificationsView
            user={user}
            notifications={notificationsQuery.data ?? []}
            loading={notificationsQuery.isLoading}
            error={notificationsQuery.isError ? notificationsQuery.error.message : ''}
            navigate={navigate}
            onMarkRead={(id) => void markNotificationsRead(id)}
            onMarkAllRead={() => void markNotificationsRead()}
          />}
          {view === 'auth' && <AuthView onSuccess={() => navigate('profile')} />}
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

function getCustomizationIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): string[] => (
    typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string'
      ? [item.id]
      : []
  ))
}

function getCustomizationNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): string[] => (
    typeof item === 'object' && item !== null && 'name' in item && typeof item.name === 'string'
      ? [item.name]
      : []
  ))
}

type RestaurantSummary = {
  id: string
  name: string
  description: string
  cuisine: string
  image: string
  rating: number
  time: number
  distance: number
  isOpen: boolean
  isFictional: boolean
  foods: Food[]
  minPrice: number
  maxPrice: number
  isPureVeg: boolean
  hasCampusDeal: boolean
  hasOffer: boolean
  matchingDishes: { id: string; name: string; price: number; restaurant: string; cuisine: string }[]
}

function getRestaurantSummaries(foods: Food[]): RestaurantSummary[] {
  const grouped = new Map<string, Food[]>()
  foods.forEach((food) => {
    const id = food.restaurantId ?? food.restaurant.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    grouped.set(id, [...(grouped.get(id) ?? []), food])
  })
  return Array.from(grouped, ([id, items]) => {
    const first = items[0]
    return {
      id,
      name: first.restaurant,
      description: first.restaurantDescription ?? `${first.cuisine} favourites, made for campus days.`,
      cuisine: first.cuisine,
      image: first.restaurantImage || first.image,
      rating: first.rating,
      time: first.time,
      distance: first.restaurantDistanceKm ?? 1,
      isOpen: first.restaurantOpen ?? true,
      isFictional: first.restaurantIsFictional ?? true,
      foods: items,
      minPrice: Math.min(...items.map((food) => food.price)),
      maxPrice: Math.max(...items.map((food) => food.price)),
      isPureVeg: items.every((food) => food.veg),
      hasCampusDeal: items.some((food) => food.tags.includes('campus-deal')),
      hasOffer: items.some((food) => food.price >= 149),
      matchingDishes: items.slice(0, 3).map((food) => ({
        id: food.id,
        name: food.name,
        price: food.price,
        restaurant: food.restaurant,
        cuisine: food.cuisine,
      })),
    }
  })
}

function mapDiscoveryRestaurant(restaurant: RestaurantDiscoveryRestaurant): RestaurantSummary {
  return { ...restaurant, foods: [] }
}

function RestaurantCard({ restaurant, openRestaurant }: { restaurant: RestaurantSummary; openRestaurant: (id: string) => void }) {
  return (
    <button className="restaurant-card" onClick={() => openRestaurant(restaurant.id)} aria-label={`Open ${restaurant.name} menu`}>
      <div className="restaurant-card-image">
        <img src={restaurant.image} alt="" loading="lazy" />
        <span className="restaurant-distance"><MapPin size={12} />{restaurant.distance.toFixed(1)} km</span>
        {restaurant.hasCampusDeal && <span className="restaurant-deal-tag"><Tag size={12} />Campus deal</span>}
      </div>
      <div className="restaurant-card-copy">
        <div className="restaurant-name-row"><h3>{restaurant.name}</h3><span className="restaurant-rating"><Star size={13} fill="currentColor" />{restaurant.rating.toFixed(1)}</span></div>
        <div className="restaurant-delivery-row"><strong><Clock3 size={14} />{restaurant.time}–{restaurant.time + 5} min</strong><span>₹{restaurant.minPrice} for one</span></div>
        <p>{restaurant.cuisine}</p>
        {restaurant.hasOffer && <div className="restaurant-card-offer"><Tag size={13} />10% off with CAMPUS10 <span>• Min. order ₹149</span></div>}
        <div className={`restaurant-open-state ${restaurant.isOpen ? 'is-open' : 'is-closed'}`}><span />{restaurant.isOpen ? 'Open now' : 'Currently closed'}{restaurant.isFictional && <small>Fictional campus partner</small>}</div>
      </div>
    </button>
  )
}

function RestaurantStrip({ title, subtitle, items, openRestaurant }: { title: string; subtitle: string; items: RestaurantSummary[]; openRestaurant: (id: string) => void }) {
  if (!items.length) return null
  return <section className="curated-section">
    <div className="discovery-section-heading"><div><h2>{title}</h2><p>{subtitle}</p></div><span>{items.length} places</span></div>
    <div className="restaurant-strip">{items.slice(0, 5).map((restaurant) => <RestaurantCard key={`${title}-${restaurant.id}`} restaurant={restaurant} openRestaurant={openRestaurant} />)}</div>
  </section>
}

function HomeView({ navigate, budget, foods, deliveryLocation, openRestaurant, onApplyOffer }: { navigate: (v: View) => void; budget: number; foods: Food[]; deliveryLocation: string; openRestaurant: (id: string) => void; onApplyOffer: () => void }) {
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('kuchkhaaye.searchHistory') ?? '[]') as string[] }
    catch { return [] }
  })
  const [cuisine, setCuisine] = useState('All')
  const [sortBy, setSortBy] = useState<RestaurantDiscoveryFilters['sortBy']>('relevance')
  const [minimumRating, setMinimumRating] = useState(0)
  const [maximumTime, setMaximumTime] = useState(0)
  const [priceRange, setPriceRange] = useState('any')
  const [vegetarianOnly, setVegetarianOnly] = useState(false)
  const [offersOnly, setOffersOnly] = useState(false)
  const [campusDealsOnly, setCampusDealsOnly] = useState(false)
  const [visibleCount, setVisibleCount] = useState(8)
  const searchTerm = search.trim().toLowerCase()
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchTerm), 250)
    return () => window.clearTimeout(timer)
  }, [searchTerm])
  const discoveryFilters: RestaurantDiscoveryFilters = {
    search: debouncedSearch,
    cuisine: cuisine === 'All' ? null : cuisine,
    minRating: minimumRating,
    maxDeliveryMinutes: maximumTime || null,
    maxPrice: priceRange === 'under149' ? 149 : priceRange === 'under199' ? 199 : null,
    vegetarianOnly,
    offersOnly,
    campusDealsOnly,
    sortBy,
  }
  const discoveryQuery = useInfiniteQuery({
    queryKey: ['restaurant-discovery', discoveryFilters],
    queryFn: ({ pageParam }) => fetchRestaurantDiscovery(discoveryFilters, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (
      lastPage.page * RESTAURANT_PAGE_SIZE + lastPage.items.length < lastPage.totalCount
        ? lastPage.page + 1
        : undefined
    ),
    enabled: isSupabaseConfigured,
    staleTime: 60_000,
  })
  const cuisinesQuery = useQuery({
    queryKey: ['discovery-cuisines'],
    queryFn: fetchRestaurantCuisines,
    enabled: isSupabaseConfigured,
    staleTime: 5 * 60_000,
  })
  const remotePages = discoveryQuery.data?.pages ?? []
  const restaurants: RestaurantSummary[] = isSupabaseConfigured
    ? remotePages.flatMap((page) => page.items.map(mapDiscoveryRestaurant))
    : getRestaurantSummaries(foods)
  const totalRestaurants = isSupabaseConfigured ? remotePages[0]?.totalCount ?? 0 : restaurants.length
  const loading = isSupabaseConfigured ? discoveryQuery.isLoading : false
  const catalogError = discoveryQuery.error instanceof Error ? discoveryQuery.error.message : ''
  const cuisineError = cuisinesQuery.error instanceof Error ? cuisinesQuery.error.message : ''
  const retryCatalog = () => { void discoveryQuery.refetch() }
  const localVisibleRestaurants = restaurants.filter((restaurant) => {
    const matchesSearch = !searchTerm || `${restaurant.name} ${restaurant.cuisine} ${restaurant.description} ${restaurant.foods.map((food) => `${food.name} ${food.category ?? ''} ${food.tags.join(' ')}`).join(' ')} ${restaurant.matchingDishes.map((food) => food.name).join(' ')}`.toLowerCase().includes(searchTerm)
    const matchesCuisine = cuisine === 'All' || restaurant.cuisine === cuisine
    const matchesRating = restaurant.rating >= minimumRating
    const matchesTime = !maximumTime || restaurant.time <= maximumTime
    const matchesPrice = priceRange === 'any' || (priceRange === 'under149' ? restaurant.minPrice <= 149 : restaurant.minPrice <= 199)
    const matchesVeg = !vegetarianOnly || restaurant.isPureVeg
    const matchesOffers = !offersOnly || restaurant.hasOffer
    const matchesCampusDeal = !campusDealsOnly || restaurant.hasCampusDeal
    return matchesSearch && matchesCuisine && matchesRating && matchesTime && matchesPrice && matchesVeg && matchesOffers && matchesCampusDeal
  }).sort((a, b) => {
    if (sortBy === 'rating') return b.rating - a.rating
    if (sortBy === 'delivery') return a.time - b.time
    if (sortBy === 'price_low') return a.minPrice - b.minPrice
    if (sortBy === 'price_high') return b.minPrice - a.minPrice
    return Number(b.isOpen) - Number(a.isOpen) || b.rating - a.rating
  })
  const visibleRestaurants = isSupabaseConfigured ? restaurants : localVisibleRestaurants
  const foodSuggestions = searchTerm
    ? isSupabaseConfigured
      ? restaurants.flatMap((restaurant) => restaurant.matchingDishes)
        .filter((food) => `${food.name} ${food.restaurant} ${food.cuisine}`.toLowerCase().includes(searchTerm))
        .slice(0, 5)
      : foods.filter((food) => `${food.name} ${food.restaurant} ${food.cuisine} ${food.category ?? ''}`.toLowerCase().includes(searchTerm)).slice(0, 5)
    : []
  const restaurantSuggestions = searchTerm
    ? restaurants.filter((restaurant) => `${restaurant.name} ${restaurant.cuisine} ${restaurant.description}`.toLowerCase().includes(searchTerm)).slice(0, 3)
    : []
  const applySearch = (value: string) => {
    const normalized = value.trim()
    if (normalized) {
      const next = [normalized, ...searchHistory.filter((item) => item.toLowerCase() !== normalized.toLowerCase())].slice(0, 5)
      setSearchHistory(next)
      localStorage.setItem('kuchkhaaye.searchHistory', JSON.stringify(next))
    }
    setSearch(normalized)
    setCuisine('All')
    setVisibleCount(8)
    setSearchOpen(false)
  }
  const cuisineIcons: Record<string, string> = {
    'North Indian': '🍛',
    'Street Food': '🍜',
    Maharashtrian: '🥘',
    Continental: '🥗',
    'South Indian': '🥞',
    Italian: '🍝',
    Chinese: '🥡',
    Desserts: '🍰',
  }
  const cuisineNames = isSupabaseConfigured
    ? cuisinesQuery.data ?? [...new Set(restaurants.map((restaurant) => restaurant.cuisine))]
    : [...new Set(restaurants.map((restaurant) => restaurant.cuisine))]
  const categories = cuisineNames
    .map((name) => ({ name, icon: cuisineIcons[name] ?? '🍽️' }))
  const topRated = [...restaurants].sort((a, b) => b.rating - a.rating)
  const fastDelivery = [...restaurants].filter((restaurant) => restaurant.time <= 24).sort((a, b) => a.time - b.time)
  const budgetMeals = [...restaurants].filter((restaurant) => restaurant.minPrice <= 149).sort((a, b) => a.minPrice - b.minPrice)
  const studentPriceLimit = Math.min(budget, 250)
  const recommended = [...restaurants].filter((restaurant) => restaurant.isOpen && restaurant.minPrice <= studentPriceLimit).sort((a, b) => b.rating - a.rating)
  const hasActiveFilters = Boolean(searchTerm || cuisine !== 'All' || sortBy !== 'relevance' || minimumRating || maximumTime || priceRange !== 'any' || vegetarianOnly || offersOnly || campusDealsOnly)
  const clearFilters = () => {
    setSearch('')
    setCuisine('All')
    setSortBy('relevance')
    setMinimumRating(0)
    setMaximumTime(0)
    setPriceRange('any')
    setVegetarianOnly(false)
    setOffersOnly(false)
    setCampusDealsOnly(false)
    setVisibleCount(8)
  }

  return (
    <div className="discovery-page">
      <section className="discovery-hero">
        <div className="discovery-hero-copy">
          <span className="demo-pill"><Sparkles size={13} />Good food, closer to campus</span>
          <h1>Your next favourite is <em>nearby.</em></h1>
          <p>Find campus-loved meals that fit your mood, schedule and student budget.</p>
        </div>
        <div className="discovery-search-wrap">
          <label className="discovery-search"><Search size={21} /><input id="discovery-search-input" maxLength={100} value={search} onFocus={() => setSearchOpen(true)} onChange={(event) => { setSearch(event.target.value); setSearchOpen(true); setVisibleCount(8) }} onKeyDown={(event) => {
            if (event.key === 'Enter') applySearch(search)
            if (event.key === 'Escape') setSearchOpen(false)
          }} placeholder="Search restaurants, dishes or cuisines" aria-label="Search restaurants, dishes or cuisines" /><button onClick={() => search ? applySearch('') : setSearchOpen(!searchOpen)} aria-label={search ? 'Clear search' : 'Show search suggestions'}>{search ? <X size={18} /> : <ArrowRight size={18} />}</button></label>
          {searchOpen && <div className="search-suggestions">
            {foodSuggestions.length > 0 || restaurantSuggestions.length > 0 ? <>
              {restaurantSuggestions.length > 0 && <><span className="suggestion-label">Restaurants</span>{restaurantSuggestions.map((restaurant) => <button key={restaurant.id} onClick={() => { setSearchOpen(false); openRestaurant(restaurant.id) }}><MapPin size={15} /><span><strong>{restaurant.name}</strong><small>{restaurant.cuisine} · {restaurant.time} min</small></span><ArrowRight size={15} /></button>)}</>}
              {foodSuggestions.length > 0 && <><span className="suggestion-label">Dishes</span>{foodSuggestions.map((food) => <button key={food.id} onClick={() => applySearch(food.name)}><Search size={15} /><span><strong>{food.name}</strong><small>{food.restaurant} · {food.cuisine}</small></span><b>₹{food.price}</b></button>)}</>}
            </> :
              <><div className="suggestion-title-row"><span className="suggestion-label">{searchTerm ? 'No dish match yet · try a popular search' : searchHistory.length ? 'Recent searches' : 'Popular searches'}</span>{searchHistory.length > 0 && !searchTerm && <button className="clear-history" onClick={() => { setSearchHistory([]); localStorage.removeItem('kuchkhaaye.searchHistory') }}>Clear</button>}</div>
                {(searchTerm ? ['Paneer', 'Rolls', 'Maggi'] : searchHistory.length ? searchHistory : ['Paneer', 'Rolls', 'Maggi']).map((item) => <button className="simple-suggestion" key={item} onClick={() => applySearch(item)}><Search size={14} />{item}</button>)}</>}
          </div>}
        </div>
        <div className="discovery-hero-note"><MapPin size={14} />{isSupabaseConfigured ? `Delivery area · ${deliveryLocation}` : 'Delivering around Bennett University · D Block'}{!isSupabaseConfigured && <span>• Sample restaurant data</span>}</div>
      </section>

      <section className="food-category-section" aria-label="Browse food categories">
        <div className="discovery-section-heading"><div><h2>What are you craving?</h2><p>Pick a flavour and find your kind of comfort.</p></div></div>
        <div className="food-category-list">{categories.map((category) => <button key={category.name} className={cuisine === category.name ? 'active' : ''} onClick={() => { setCuisine(cuisine === category.name ? 'All' : category.name); setSearch(''); setSearchOpen(false); setVisibleCount(8) }}><span aria-hidden="true">{category.icon}</span><strong>{category.name}</strong></button>)}</div>
      </section>

      <section className="promo-and-campus">
        <article className="offer-banner">
          <div className="offer-banner-mark"><Tag size={22} /></div>
          <div><span>YOUR CAMPUS, YOUR DEAL</span><h2>Save 10% on your next meal</h2><p>Use <strong>CAMPUS10</strong> on orders of ₹149 or more. Valid on eligible campus menus.</p></div>
          <button onClick={onApplyOffer}>Use offer <ArrowRight size={16} /></button>
        </article>
        <article className="campus-shortcut">
          <div className="campus-shortcut-head"><span><Sparkles size={15} /> CAMPUS MODE</span><span>Made for student life</span></div>
          <div className="campus-shortcut-links">
            <button onClick={() => navigate('budgeter')}><span>₹</span><strong>Budgeter</strong><small>Eat well for less</small></button>
            <button onClick={() => navigate('hostel')}><span><Clock3 size={17} /></span><strong>Hostel Hours</strong><small>Find food open now</small></button>
            <button onClick={() => navigate('drops')}><span><Users size={17} /></span><strong>Campus Drops</strong><small>Order together</small></button>
            <button onClick={() => navigate('mess')}><span><UtensilsCrossed size={17} /></span><strong>Mess Escape</strong><small>Try something else</small></button>
          </div>
          <button className="wallet-shortcut" onClick={() => navigate('wallet')}><WalletCards size={16} /> Monthly budget <strong>₹{budget.toLocaleString('en-IN')}</strong><ChevronRight size={15} /></button>
        </article>
      </section>

      {!hasActiveFilters && <div className="curated-discovery">
        <RestaurantStrip title="Top rated around campus" subtitle="Student favourites worth coming back for" items={topRated} openRestaurant={openRestaurant} />
        <RestaurantStrip title="Good food, less waiting" subtitle="Quick picks for in-between lectures" items={fastDelivery} openRestaurant={openRestaurant} />
        <RestaurantStrip title="Budget-friendly bites" subtitle="Satisfying meals that leave room in your wallet" items={budgetMeals} openRestaurant={openRestaurant} />
        <RestaurantStrip title="Recommended for students" subtitle={`Campus favourites with meals starting under ₹${studentPriceLimit.toLocaleString('en-IN')}`} items={recommended} openRestaurant={openRestaurant} />
      </div>}

      <section className="restaurant-discovery" id="restaurants">
        <div className="discovery-section-heading restaurant-heading"><div><span className="eyebrow">From the campus neighbourhood</span><h2>Restaurants to explore <span>{loading ? '…' : totalRestaurants}</span></h2><p>{loading ? 'Loading campus restaurants…' : `${totalRestaurants} ${totalRestaurants === 1 ? 'restaurant' : 'restaurants'} match your filters`}</p></div><button className="text-button" onClick={() => navigate('hostel')}>Hostel Hours <ArrowRight size={15} /></button></div>
        {cuisineError && <div className="catalog-inline-error" role="alert">{cuisineError}<button onClick={() => void cuisinesQuery.refetch()}>Retry</button></div>}
        <div className="restaurant-filter-bar" aria-label="Restaurant filters">
          <button className="filter-label" aria-label="Reset all restaurant filters" disabled={!hasActiveFilters} onClick={clearFilters}><SlidersHorizontal size={15} />Filter</button>
          <label className="filter-select"><ArrowUpDown size={14} /><span>Sort by</span><select aria-label="Sort restaurants by" value={sortBy} onChange={(event) => setSortBy(event.target.value as RestaurantDiscoveryFilters['sortBy'])}><option value="relevance">Relevance</option><option value="rating">Rating</option><option value="delivery">Delivery time</option><option value="price_low">Price: low to high</option><option value="price_high">Price: high to low</option></select></label>
          <label className="filter-select"><Star size={14} /><span>Rating</span><select aria-label="Minimum rating" value={minimumRating} onChange={(event) => setMinimumRating(Number(event.target.value))}><option value={0}>Any</option><option value={4}>4.0+</option><option value={4.5}>4.5+</option><option value={4.7}>4.7+</option></select></label>
          <label className="filter-select"><Clock3 size={14} /><span>Delivery</span><select aria-label="Delivery time" value={maximumTime} onChange={(event) => setMaximumTime(Number(event.target.value))}><option value={0}>Any time</option><option value={20}>Under 20 min</option><option value={25}>Under 25 min</option><option value={30}>Under 30 min</option></select></label>
          <button className={`filter-chip ${vegetarianOnly ? 'selected' : ''}`} aria-pressed={vegetarianOnly} onClick={() => setVegetarianOnly(!vegetarianOnly)}><Leaf size={14} />Pure veg</button>
          <button className={`filter-chip ${offersOnly ? 'selected' : ''}`} aria-pressed={offersOnly} onClick={() => setOffersOnly(!offersOnly)}><Tag size={14} />Offers</button>
          <label className="filter-select"><IndianRupee size={14} /><span>Price range</span><select aria-label="Restaurant price range" value={priceRange} onChange={(event) => setPriceRange(event.target.value)}><option value="any">Any price</option><option value="under149">Under ₹149</option><option value="under199">Under ₹199</option></select></label>
          <button className={`filter-chip ${campusDealsOnly ? 'selected' : ''}`} aria-pressed={campusDealsOnly} onClick={() => setCampusDealsOnly(!campusDealsOnly)}><Sparkles size={14} />Campus deals</button>
        </div>
        <div className="restaurant-results-grid">
          {loading && Array.from({ length: 6 }, (_, index) => <div key={index} className="restaurant-skeleton" aria-hidden="true"><div /><span /><span /><span /></div>)}
          {!loading && catalogError && <div className="catalog-error-state" role="alert"><strong>We couldn’t load campus restaurants.</strong><span>{catalogError}</span><button className="outline-button" onClick={() => void retryCatalog()}>Try again</button></div>}
          {!loading && !catalogError && visibleRestaurants.slice(0, isSupabaseConfigured ? visibleRestaurants.length : visibleCount).map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} openRestaurant={openRestaurant} />)}
          {!loading && !catalogError && visibleRestaurants.length === 0 && <div className="empty-results">No campus restaurants match those filters. Try a different cuisine, search or price range.</div>}
        </div>
        {!isSupabaseConfigured && visibleRestaurants.length > visibleCount && <button className="load-more-restaurants" onClick={() => setVisibleCount((count) => count + 8)}>Show more restaurants <ChevronDown size={16} /></button>}
        {isSupabaseConfigured && discoveryQuery.hasNextPage && <button className="load-more-restaurants" disabled={discoveryQuery.isFetchingNextPage} onClick={() => void discoveryQuery.fetchNextPage()}>{discoveryQuery.isFetchingNextPage ? 'Loading more…' : 'Show more restaurants'} <ChevronDown size={16} /></button>}
      </section>
    </div>
  )
}

function FoodCard({ food, addToCart, compact = false }: { food: Food; addToCart: (f: Food) => void; compact?: boolean }) {
  const [favorite, setFavorite] = useState(() => {
    try { return (JSON.parse(localStorage.getItem('kuchkhaaye.favorites') ?? '[]') as string[]).includes(food.id) }
    catch { return false }
  })
  const toggleFavorite = () => {
    let favorites: string[] = []
    try { favorites = JSON.parse(localStorage.getItem('kuchkhaaye.favorites') ?? '[]') as string[] } catch { favorites = [] }
    const updated = favorite ? favorites.filter((id) => id !== food.id) : [...new Set([...favorites, food.id])]
    localStorage.setItem('kuchkhaaye.favorites', JSON.stringify(updated))
    setFavorite(!favorite)
  }
  return (
    <article className={`food-card ${compact ? 'compact' : ''}`}>
      <div className="food-image">
        <img src={food.image} alt={food.name} />
        <button className={`heart-button ${favorite ? 'favorited' : ''}`} aria-label={favorite ? `Remove ${food.name} from saved items` : `Save ${food.name}`} aria-pressed={favorite} onClick={toggleFavorite}><Heart size={17} fill={favorite ? 'currentColor' : 'none'} /></button>
        {food.veg && <span className="veg-tag"><Leaf size={12} /> Veg</span>}
      </div>
      <div className="food-info">
        <div className="food-title"><h3>{food.name}</h3><span className="rating"><Star size={12} fill="currentColor" />{food.rating}</span></div>
        <p>{food.restaurant} · {food.cuisine}</p>
        <div className="food-meta"><strong>₹{food.price}</strong><span><Clock3 size={14} />{food.time} min</span></div>
        <button className="add-button" disabled={!food.available} onClick={() => addToCart(food)}><Plus size={16} /> {food.available ? 'Add' : 'Unavailable'}</button>
      </div>
    </article>
  )
}

function RestaurantDetailView({ restaurantId, foods, cart, addToCart, removeFromCart, onApplyOffer, navigate }: {
  restaurantId?: string
  foods: Food[]
  cart: Food[]
  addToCart: (food: Food, selectedCustomizations?: FoodCustomization[]) => void
  removeFromCart: (id: string) => void
  onApplyOffer: () => void
  navigate: (view: View) => void
}) {
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [vegetarianOnly, setVegetarianOnly] = useState(false)
  const [customizingFood, setCustomizingFood] = useState<Food | null>(null)
  const [selectedCustomizationIds, setSelectedCustomizationIds] = useState<string[]>([])
  const restaurants = getRestaurantSummaries(foods)
  const restaurant = restaurants.find((item) => item.id === restaurantId)
  if (!restaurant && foods.length === 0) return <div className="loading-panel">Loading this campus menu…</div>
  if (!restaurant) return <section className="empty-cart"><div><UtensilsCrossed /></div><h1>Restaurant not found</h1><p>This restaurant is not in the current campus catalog.</p><button className="primary-button" onClick={() => navigate('home')}>Back to restaurants <ArrowRight size={17} /></button></section>

  const categories = ['All', ...new Set(restaurant.foods.map((food) => food.category ?? 'Menu'))]
  const menu = restaurant.foods.filter((food) => (selectedCategory === 'All' || (food.category ?? 'Menu') === selectedCategory)
    && (!vegetarianOnly || food.veg)
    && `${food.name} ${food.description ?? ''} ${food.tags.join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()))
  const openCustomizations = (food: Food) => {
    setCustomizingFood(food)
    setSelectedCustomizationIds((food.customizations ?? []).filter((item) => item.required).map((item) => item.id))
  }
  const addCustomizedFood = () => {
    if (!customizingFood) return
    const selected = (customizingFood.customizations ?? []).filter((item) => selectedCustomizationIds.includes(item.id))
    addToCart(customizingFood, selected)
    setCustomizingFood(null)
  }

  return <section className="restaurant-detail">
    <button className="back-to-discovery" onClick={() => navigate('home')}><ChevronRight size={16} />All campus restaurants</button>
    <div className="restaurant-detail-hero">
      <img src={restaurant.image} alt={`${restaurant.name} food`} />
      <div className="restaurant-detail-overlay" />
      <div className="restaurant-detail-title"><span>{restaurant.isFictional && 'FICTIONAL CAMPUS PARTNER'}</span><h1>{restaurant.name}</h1><p>{restaurant.description}</p></div>
    </div>
    <div className="restaurant-detail-summary">
      <span className="detail-rating"><Star size={15} fill="currentColor" />{restaurant.rating.toFixed(1)} <small>campus rating</small></span>
      <span><Clock3 size={15} />{restaurant.time}–{restaurant.time + 5} min</span>
      <span><MapPin size={15} />{restaurant.distance.toFixed(1)} km away</span>
      <span className={restaurant.isOpen ? 'detail-open' : 'detail-closed'}><i />{restaurant.isOpen ? 'Open now' : 'Currently closed'}</span>
    </div>
    <div className="restaurant-detail-offer"><Tag size={17} /><div><strong>10% off with CAMPUS10</strong><span>Minimum order ₹149 · Coupon is validated at checkout</span></div><button onClick={onApplyOffer}>Apply at checkout</button></div>
    <div className="restaurant-menu-heading"><div><span className="eyebrow">Made fresh for you</span><h2>Menu</h2></div><label className="menu-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${restaurant.name}`} aria-label={`Search ${restaurant.name} menu`} /></label></div>
    <div className="menu-filters">
      <div className="menu-category-tabs" role="tablist" aria-label="Menu categories">{categories.map((category) => <button key={category} className={selectedCategory === category ? 'active' : ''} onClick={() => setSelectedCategory(category)}>{category}</button>)}</div>
      <button className={`filter-chip ${vegetarianOnly ? 'selected' : ''}`} aria-pressed={vegetarianOnly} onClick={() => setVegetarianOnly(!vegetarianOnly)}><Leaf size={14} />Veg only</button>
    </div>
    <div className="restaurant-menu-list">
      {menu.map((food) => {
        const quantity = cart.filter((item) => item.id === food.id).length
        return <article className="menu-item-card" key={food.id}>
          <div className="menu-item-copy"><span className={`dietary-mark ${food.veg ? 'veg' : 'nonveg'}`} aria-label={food.veg ? 'Vegetarian' : 'Non-vegetarian'}><i /></span><h3>{food.name}</h3><strong>₹{food.price}</strong><p>{food.description || `${food.cuisine} favourite, made fresh to order.`}</p>{food.tags.includes('campus-deal') && <span className="menu-deal"><Sparkles size={12} />Student deal</span>}{food.customizations && food.customizations.length > 0 && <span className="menu-customization-note">Customizations available</span>}</div>
          <div className="menu-item-image"><img src={food.image} alt="" loading="lazy" />
            {quantity ? <div className="menu-quantity"><button aria-label={`Remove one ${food.name}`} onClick={() => removeFromCart(food.id)}>−</button><strong>{quantity}</strong><button aria-label={`Add one ${food.name}`} onClick={() => food.customizations?.length ? openCustomizations(food) : addToCart(food)} disabled={!food.available}>+</button></div>
              : <button className="menu-add-button" disabled={!food.available} onClick={() => food.customizations?.length ? openCustomizations(food) : addToCart(food)}>{food.available ? food.customizations?.length ? 'CUSTOMIZE' : 'ADD' : 'UNAVAILABLE'}</button>}
          </div>
        </article>
      })}
      {menu.length === 0 && <div className="empty-results">No menu items match this search. Try another dish or category.</div>}
    </div>
    {customizingFood && <div className="customization-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCustomizingFood(null) }}>
      <section className="customization-dialog" role="dialog" aria-modal="true" aria-labelledby="customization-title">
        <div className="customization-heading"><div><span className="eyebrow">Make it yours</span><h2 id="customization-title">{customizingFood.name}</h2></div><button className="address-delete" aria-label="Close customizations" onClick={() => setCustomizingFood(null)}><X size={18} /></button></div>
        <p>Choose available add-ons. Required options are included automatically.</p>
        <div className="customization-options">{(customizingFood.customizations ?? []).map((item) => <label key={item.id}>
          <input type="checkbox" checked={selectedCustomizationIds.includes(item.id)} disabled={item.required} onChange={(event) => setSelectedCustomizationIds((ids) => event.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} />
          <span>{item.name}{item.required && <small>Required</small>}</span><strong>{item.additionalPrice ? `+₹${item.additionalPrice}` : 'Included'}</strong>
        </label>)}</div>
        <button className="primary-button full" onClick={addCustomizedFood}>Add item · ₹{customizingFood.price + (customizingFood.customizations ?? []).filter((item) => selectedCustomizationIds.includes(item.id)).reduce((sum, item) => sum + item.additionalPrice, 0)}</button>
      </section>
    </div>}
    <p className="menu-demo-note">Menu items and prices are from the campus catalog. Fictional demo businesses are identified above.</p>
  </section>
}

const DEFAULT_BUDGET = 150

function BudgeterView({ addToCart, foods }: { navigate: (v: View) => void; addToCart: (f: Food) => void; foods: Food[] }) {
  const [prompt, setPrompt] = useState('I’m hungry, have ₹150 and want something spicy')
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [budget, setBudget] = useState(DEFAULT_BUDGET)
  const [summary, setSummary] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  const [results, setResults] = useState<Food[]>([])
  const [provider, setProvider] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [vegetarian, setVegetarian] = useState(false)
  const [spicy, setSpicy] = useState(false)
  const [maxMinutes, setMaxMinutes] = useState(90)
  const [swiggy, setSwiggy] = useState<SwiggyStatus>({ enabled: false, connected: false })
  const [useLive, setUseLive] = useState(false)
  const [liveBusy, setLiveBusy] = useState(false)
  const [liveMessage, setLiveMessage] = useState('')
  const [liveShown, setLiveShown] = useState(false)
  const swiggyInit = useRef<Promise<SwiggyStatus> | null>(null)

  useEffect(() => {
    let cancelled = false
    // One shared promise so React StrictMode's double effect cannot use the single-use OAuth state twice.
    swiggyInit.current ??= (async () => {
      const returned = readSwiggyReturn(window.location.search, isSwiggySignInPending())
      if (returned) {
        window.history.replaceState({}, '', window.location.pathname)
        try {
          await finishSwiggyConnect(returned.code, returned.state)
          setLiveMessage('Swiggy connected. Turn on “Use live Swiggy menu” to try it.')
        } catch (reason) {
          setLiveMessage(reason instanceof Error ? reason.message : 'Could not connect Swiggy.')
        }
      }
      return getSwiggyStatus()
    })()
    void swiggyInit.current.then((status) => { if (!cancelled) setSwiggy(status) })
    return () => { cancelled = true }
  }, [])

  const connectSwiggy = async () => {
    setLiveBusy(true)
    setLiveMessage('')
    try {
      window.location.assign(await startSwiggyConnect())
    } catch (reason) {
      setLiveMessage(reason instanceof Error ? reason.message : 'Could not start the Swiggy connection.')
      setLiveBusy(false)
    }
  }
  const disconnectLive = async () => {
    setLiveBusy(true)
    await disconnectSwiggy()
    setSwiggy((current) => ({ ...current, connected: false }))
    setUseLive(false)
    setLiveMessage('Swiggy disconnected.')
    setLiveBusy(false)
  }

  const submit = async () => {
    setLoading(true)
    setSearched(false)
    setLiveMessage('')
    try {
      const parsed = parsePrompt(prompt)
      const budgetProblem = parsed.budget === null ? parsed.issues.find((issue) => issue.startsWith('Budget')) : undefined
      if (budgetProblem) {
        setNotes([budgetProblem])
        setSummary('')
        setResults([])
        setProvider('input check')
        setLoading(false)
        setSearched(true)
        return
      }
      // Each message is parsed on its own: a budget from an earlier prompt never leaks into this one.
      const nextBudget = parsed.budget ?? DEFAULT_BUDGET
      const nextVegetarian = parsed.diet ? parsed.diet === 'veg' : vegetarian
      const nextNonVeg = parsed.diet === 'nonveg'
      const nextSpicy = parsed.avoidSpicy ? false : parsed.spicy || spicy
      const nextMinutes = parsed.maxMinutes ?? maxMinutes
      setBudget(nextBudget)
      const response = await recommendFoods(prompt, nextBudget, foods, {
        vegetarian: nextVegetarian,
        nonVegetarian: nextNonVeg,
        spicy: nextSpicy,
        avoidSpicy: parsed.avoidSpicy,
        maxMinutes: nextMinutes,
        keywords: parsed.keywords,
        cheap: parsed.cheap,
        people: parsed.people,
        live: useLive && swiggy.connected,
      })
      const used = [
        `₹${nextBudget}${parsed.people > 1 ? ` for ${parsed.people} people (₹${Math.floor(nextBudget / parsed.people)} each)` : ' budget'}`,
        nextVegetarian ? 'vegetarian' : nextNonVeg ? 'non-vegetarian' : '',
        nextSpicy ? 'spicy' : parsed.avoidSpicy ? 'not spicy' : '',
        nextMinutes < 90 ? `delivery within ${nextMinutes} min` : '',
        response.keywordsApplied ? `matching “${parsed.keywords.filter((word) => !response.unmatchedKeywords.includes(word)).map((word) => parsed.keywordLabels[word] ?? word).join(' ')}”` : '',
      ].filter(Boolean)
      const extra: string[] = [...parsed.issues]
      if (response.liveNotice) extra.push(response.liveNotice)
      if (parsed.budget === null) extra.push(`No budget found in your message, so I used ₹${DEFAULT_BUDGET}. Add something like “under ₹120” to change it.`)
      if (response.unmatchedKeywords.length) extra.push(`Nothing on the menu matches “${response.unmatchedKeywords.map((word) => parsed.keywordLabels[word] ?? word).join(', ')}”${response.keywordsApplied ? ', so I ignored it' : '. Try a dish like paneer, biryani, maggi or roll'}.`)
      setSummary(`Using ${used.join(' · ')}.`)
      setNotes(extra)
      setResults(response.items)
      setProvider(response.provider)
      setLiveShown(response.source === 'swiggy')
      setLoading(false)
      setSearched(true)
    } catch (reason) {
      setProvider(reason instanceof Error ? reason.message : 'Recommendation request failed.')
      setNotes([])
      setSummary('')
      setResults([])
      setLoading(false)
      setSearched(true)
    }
  }

  const promptChips = ['₹150 · spicy', 'Veg under ₹120', '₹250 for two', 'Hungry in 30 min']

  return (
    <>
      <PageHeading eyebrow="Deterministic demo AI" title="AI Food Budgeter" action={<span className="demo-label">{liveShown ? 'Live Swiggy data' : 'Demo mode'}</span>} />
      <div className="budgeter-layout">
        <section className="chat-panel">
          <div className="chat-heading"><div className="bot-avatar"><Bot /></div><div><strong>Khaaye AI</strong><span><i /> Ready to help</span></div></div>
          <div className="chat-body">
            <div className="user-message">{prompt}</div>
            {searched && <div className="assistant-message"><div className="mini-bot"><Sparkles size={14} /></div><div><strong>{results.length ? 'I found these for you' : 'No matches'}</strong>{summary && <p>{summary}</p>}{notes.map((note) => <p key={note} className="assistant-note">{note}</p>)}</div></div>}
          </div>
          <div className="prompt-area">
            <div className="prompt-chips">{promptChips.map((chip) => <button key={chip} onClick={() => setPrompt(chip)}>{chip}</button>)}</div>
            <div className="prompt-box"><input value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="What are you craving?" /><button onClick={submit} aria-label="Send"><ArrowRight /></button></div>
          </div>
        </section>
        <section className="recommendations">
          {swiggy.enabled && (
            <div className="swiggy-live-panel">
              {swiggy.connected ? (
                <>
                  <label><input type="checkbox" checked={useLive} onChange={(event) => setUseLive(event.target.checked)} /> Use live Swiggy menu <small>(read-only)</small></label>
                  <button onClick={disconnectLive} disabled={liveBusy}>Disconnect</button>
                </>
              ) : (
                <>
                  <span>Live Swiggy menu <small>(beta, read-only)</small></span>
                  <button onClick={connectSwiggy} disabled={liveBusy}>Connect Swiggy</button>
                </>
              )}
            </div>
          )}
          {liveMessage && <p className="assistant-note" role="status">{liveMessage}</p>}
          <div className="result-heading"><div><span>{searched ? `Ranked by ${provider}` : 'Best matches'}</span><strong>{loading ? 'Finding food…' : `${(searched ? results : foods.slice(0, 3)).length} recommendations`}</strong></div><button className="filter-button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}><Menu size={15} /> Filters</button></div>
          {filtersOpen && <div className="recommendation-filters"><label><input type="checkbox" checked={vegetarian} onChange={(event) => setVegetarian(event.target.checked)} /> Vegetarian</label><label><input type="checkbox" checked={spicy} onChange={(event) => setSpicy(event.target.checked)} /> Spicy</label><label>Max delivery<select value={maxMinutes} onChange={(event) => setMaxMinutes(Number(event.target.value))}><option value={20}>20 min</option><option value={30}>30 min</option><option value={45}>45 min</option><option value={90}>Any time</option></select></label><button onClick={() => void submit()}>Apply & search</button></div>}
          {loading ? (
            <div className="loading-list">{[1,2,3].map((n) => <div className="skeleton" key={n}><div /><span /><span /></div>)}</div>
          ) : (
            <div className="recommendation-list">
              {(searched ? results : foods.slice(0, 3)).map((food, index) => (
                <article className="recommendation" key={food.id}>
                  <div className="rank">{index + 1}</div>
                  <img src={food.image} alt={food.name} />
                  <div className="recommendation-copy"><div><h3>{food.name}</h3><strong>₹{food.price}</strong></div><p>{food.restaurant} · <Star size={12} fill="currentColor" /> {food.rating}</p><div className="match-reason"><Sparkles size={13} />{food.reason}</div><div className="rec-footer"><span><Clock3 size={13} />{food.time} min</span><b>₹{budget - food.price} left</b></div></div>
                  {food.source === 'swiggy'
                    ? <span className="swiggy-order-note">Order in the Swiggy app</span>
                    : <button className="round-add" onClick={() => addToCart(food)} aria-label={`Add ${food.name}`}><Plus /></button>}
                </article>
              ))}
              {searched && liveShown && results.length > 0 && <p className="swiggy-attribution">Powered by Swiggy. Prices, availability and delivery times come from Swiggy and can change. This app does not place Swiggy orders.</p>}
              {searched && results.length === 0 && <div className="empty-results">No available menu item fits all of that. Try a higher budget, a longer delivery time or fewer filters.</div>}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

function WalletView({ budget, setBudget, navigate, user }: { budget: number; setBudget: (n: number) => void; navigate: (v: View) => void; user: User | null }) {
  const [editing, setEditing] = useState(false)
  const [draftBudget, setDraftBudget] = useState(String(budget))
  const [saveError, setSaveError] = useState('')
  const walletQuery = useQuery({
    queryKey: ['wallet', user?.id],
    enabled: Boolean(user && supabase),
    queryFn: async () => {
      if (!user || !supabase) return null
      const [profileResult, transactionResult] = await Promise.all([
        supabase.from('profiles').select('monthly_food_budget').eq('id', user.id).single(),
        supabase.from('spending_transactions').select('amount,description,category,created_at').eq('user_id', user.id).order('created_at', { ascending: false }),
      ])
      if (profileResult.error) throw new Error(`Could not load your budget: ${profileResult.error.message}`)
      if (transactionResult.error) throw new Error(`Could not load spending history: ${transactionResult.error.message}`)
      return { limit: profileResult.data.monthly_food_budget, transactions: transactionResult.data ?? [], checkedAt: Date.now() }
    },
  })
  const now = walletQuery.data?.checkedAt ?? appStartedAt.getTime()
  const monthStart = new Date(now)
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const currentWeek = new Date(now - 7 * 24 * 60 * 60 * 1000)
  const transactions = walletQuery.data?.transactions ?? []
  const activeBudget = walletQuery.data?.limit ?? budget
  const spent = isSupabaseConfigured ? transactions.filter((item) => new Date(item.created_at) >= monthStart).reduce((sum, item) => sum + item.amount, 0) : 1840
  const weeklySpent = isSupabaseConfigured ? transactions.filter((item) => new Date(item.created_at) >= currentWeek).reduce((sum, item) => sum + item.amount, 0) : 920
  const remaining = activeBudget - spent
  const percentage = activeBudget > 0 ? Math.min(100, Math.round((spent / activeBudget) * 100)) : 0
  const daysElapsed = Math.max(1, Math.ceil((now - monthStart.getTime()) / (24 * 60 * 60 * 1000)))
  const daysInMonth = new Date(new Date(now).getFullYear(), new Date(now).getMonth() + 1, 0).getDate()
  const projectedRemaining = activeBudget - Math.round(spent / daysElapsed * daysInMonth)
  const categoryTotals = new Map<string, number>()
  transactions.forEach((item) => categoryTotals.set(item.category, (categoryTotals.get(item.category) ?? 0) + item.amount))
  const topCategory = [...categoryTotals.entries()].sort((a, b) => b[1] - a[1])[0]
  const dailyBars = Array.from({ length: 7 }, (_, index) => {
    if (!isSupabaseConfigured) return [58,82,46,76,64,88,52][index]
    const date = new Date(now)
    date.setDate(date.getDate() - (6 - index))
    const value = transactions.filter((item) => new Date(item.created_at).toDateString() === date.toDateString()).reduce((sum, item) => sum + item.amount, 0)
    return Math.max(4, Math.min(100, Math.round(value / Math.max(1, weeklySpent) * 100)))
  })
  const saveBudget = async () => {
    const nextBudget = Number(draftBudget)
    if (!Number.isInteger(nextBudget) || nextBudget < 0 || nextBudget > 100000) { setSaveError('Budget must be between ₹0 and ₹100,000.'); return }
    if (user && supabase) {
      const { error } = await supabase.from('profiles').update({ monthly_food_budget: nextBudget }).eq('id', user.id)
      if (error) { setSaveError(`Budget could not be saved: ${error.message}`); return }
      const budgetResult = await supabase.from('student_budgets').upsert({ user_id: user.id, monthly_limit: nextBudget }, { onConflict: 'user_id' })
      if (budgetResult.error) { setSaveError(`Profile budget saved, but wallet limit failed: ${budgetResult.error.message}`); return }
      await walletQuery.refetch()
    } else {
      setBudget(nextBudget)
    }
    setSaveError('')
    setEditing(false)
  }
  return (
    <>
      <PageHeading eyebrow={isSupabaseConfigured && user ? 'Live spending tracker' : 'Local sample data · not stored value'} title="Student Spending Tracker" action={<button className="outline-button" onClick={() => { setDraftBudget(String(activeBudget)); setEditing(!editing) }}><CreditCard size={17} />{editing ? 'Close editor' : 'Edit budget'}</button>} />
      {walletQuery.isLoading && <div className="loading-panel">Loading spending data…</div>}
      {walletQuery.isError && <div className="backend-alert" role="alert">{walletQuery.error.message}</div>}
      {editing && <div className="budget-editor"><label>Monthly food budget (₹)<input type="number" min="0" max="100000" value={draftBudget} onChange={(event) => setDraftBudget(event.target.value)} /></label><button className="primary-button" onClick={() => void saveBudget()}>Save budget</button>{saveError && <p className="form-error">{saveError}</p>}</div>}
      <div className="wallet-layout">
        <section className="wallet-card">
          <div className="wallet-card-top"><div><span>Available this month</span><strong>₹{remaining.toLocaleString('en-IN')}</strong></div><div className="wallet-icon"><IndianRupee /></div></div>
          <div className="progress-track"><div style={{ width: `${percentage}%` }} /></div>
          <div className="wallet-stats"><div><span>Monthly budget</span><strong>₹{activeBudget.toLocaleString('en-IN')}</strong></div><div><span>Spent</span><strong>₹{spent.toLocaleString('en-IN')}</strong></div><div><span>7-day total</span><strong>₹{weeklySpent.toLocaleString('en-IN')}</strong></div></div>
        </section>
        <section className="spending-chart">
          <div className="chart-head"><div><span>Weekly spending</span><strong>₹{weeklySpent.toLocaleString('en-IN')} last 7 days</strong></div><span className="good-change">{isSupabaseConfigured && user ? 'Actual' : 'Sample'}</span></div>
          <div className="bar-chart">
            {dailyBars.map((height, i) => <div key={i}><div className={i === 6 ? 'peak' : ''} style={{ height: `${height}%` }} /><span>{['M','T','W','T','F','S','S'][i]}</span></div>)}
          </div>
        </section>
      </div>
      <div className="wallet-bottom">
        <section className="insights-card"><PageHeading title={isSupabaseConfigured && user ? 'Spending insights' : 'Sample insights'} /><div className="insight"><div className="insight-icon"><Sparkles /></div><div><strong>{isSupabaseConfigured && user ? 'Month-end estimate' : 'Sample projection'}</strong><p>{isSupabaseConfigured && user ? `At your current pace, estimated remaining budget is ₹${projectedRemaining.toLocaleString('en-IN')}.` : 'Illustrative only: sample spending is not a real transaction history.'}</p></div></div><div className="insight"><div className="insight-icon green"><Coffee /></div><div><strong>{isSupabaseConfigured && user ? 'Top recorded category' : 'Sample category insight'}</strong><p>{isSupabaseConfigured && user ? topCategory ? `${topCategory[0]} currently accounts for ₹${topCategory[1].toLocaleString('en-IN')} net spending.` : 'No spending categories are recorded yet.' : 'The sample category breakdown is illustrative and not based on your orders.'}</p></div></div></section>
        <section className="transactions"><div className="section-line"><strong>{isSupabaseConfigured && user ? 'Recent transactions' : 'Sample transactions'}</strong><button onClick={() => navigate('cart')}>View cart</button></div>{(isSupabaseConfigured && user ? transactions.slice(0, 3).map((item) => [item.description, new Date(item.created_at).toLocaleDateString(), `${item.amount < 0 ? '−' : ''}₹${Math.abs(item.amount).toLocaleString('en-IN')}`]) : [
          ['Pasta & paneer bowl','Today · Daawat Daily','₹229'],
          ['Masala chai + bun','Yesterday · Chai Adda','₹89'],
          ['Rajma rice','Oct 12 · North Mess','₹119'],
        ]).map((row) => <div className="transaction" key={`${row[0]}-${row[1]}`}><div className="transaction-icon"><ShoppingBag /></div><div><strong>{row[0]}</strong><span>{row[1]}{isSupabaseConfigured && user ? '' : ' · Sample'}</span></div><b>{row[2]}</b></div>)}
          {isSupabaseConfigured && user && !transactions.length && <div className="empty-results">No spending transactions yet. Your completed orders will appear here.</div>}
        </section>
      </div>
    </>
  )
}

function HostelView({ addToCart, foods }: { addToCart: (f: Food) => void; navigate: (v: View) => void; foods: Food[] }) {
  const [period, setPeriod] = useState('Lunch Break')
  const periods = ['Breakfast Rush','Lunch Break','Evening Chai','Dinner Time','Midnight Cravings']
  const periodTag: Record<string, string> = { 'Breakfast Rush': 'breakfast', 'Lunch Break': 'lunch', 'Evening Chai': 'snacks', 'Dinner Time': 'dinner', 'Midnight Cravings': 'midnight' }
  const periodFoods = foods.filter((food) => food.available && food.tags.includes(periodTag[period]))
  return (
    <>
      <PageHeading eyebrow="Campus menu tags · restaurant open status only" title="Hostel Hours" action={<span className="demo-label"><MapPin size={14} /> Campus radius unavailable</span>} />
      <div className="period-tabs">
        {periods.map((p) => (
          <button key={p} className={period === p ? 'active' : ''} onClick={() => setPeriod(p)}>
            {(p === 'Breakfast Rush' || p === 'Evening Chai') ? <Coffee size={16} /> : <UtensilsCrossed size={16} />}
            {p}
          </button>
        ))}
      </div>
      <section className="availability-banner"><div><Clock3 /><span><strong>{period} picks</strong><small>Filtered by menu tags; no opening-hour schedule is configured.</small></span></div><b>{periodFoods.length} dishes</b></section>
      <div className="hostel-grid">{periodFoods.map((food) => <FoodCard key={food.id} food={food} addToCart={addToCart} />)}{periodFoods.length === 0 && <div className="empty-results">No available dishes carry this meal-period tag. Restaurant opening hours have not been configured.</div>}</div>
    </>
  )
}

type CampusDrop = { id: string; title: string; destination: string; cutoff_at: string; delivery_window: string; target_participants: number; status: string; participant_count: number; joined: boolean }

function DropsView({ navigate, user }: { navigate: (v: View) => void; user: User | null }) {
  const [demoJoined, setDemoJoined] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [creating, setCreating] = useState(false)
  const dropsQuery = useQuery<{ items: CampusDrop[]; checkedAt: number }>({
    queryKey: ['campus-drops', user?.id],
    enabled: Boolean(isSupabaseConfigured && user && supabase),
    refetchInterval: isSupabaseConfigured && user ? 15_000 : false,
    queryFn: async () => {
      if (!supabase) return { items: [], checkedAt: appStartedAt.getTime() }
      const { data, error } = await supabase.rpc('list_campus_drops')
      if (error) throw new Error(`Could not load campus drops: ${error.message}`)
      return { items: (data ?? []) as CampusDrop[], checkedAt: Date.now() }
    },
  })

  const changeParticipation = async (drop: CampusDrop) => {
    if (!user) { navigate('auth'); return }
    if (!supabase) return
    setActionError('')
    setActionMessage('')
    const { error } = drop.joined
      ? await supabase.rpc('leave_campus_drop', { p_drop_id: drop.id })
      : await supabase.rpc('join_campus_drop', { p_drop_id: drop.id })
    if (error) { setActionError(`Could not update participation: ${error.message}`); return }
    setActionMessage(drop.joined ? 'You left the campus drop.' : 'You joined the campus drop.')
    await dropsQuery.refetch()
  }

  const createDrop = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user || !supabase) { navigate('auth'); return }
    setCreating(true)
    setActionError('')
    const formData = new FormData(event.currentTarget)
    const cutoff = new Date(Date.now() + 30 * 60_000)
    const delivery = new Date(cutoff.getTime() + 30 * 60_000)
    const { error } = await supabase.rpc('create_campus_drop', {
      p_title: String(formData.get('title')),
      p_destination: String(formData.get('destination')),
      p_cutoff_at: cutoff.toISOString(),
      p_delivery_window: delivery.toISOString(),
      p_target_participants: Number(formData.get('target')),
      p_hostel_id: null,
    })
    setCreating(false)
    if (error) { setActionError(`Could not create campus drop: ${error.message}`); return }
    setShowCreate(false)
    setActionMessage('Campus drop created. Invite campusmates to join before the cutoff.')
    await dropsQuery.refetch()
  }

  const onlineDrops = dropsQuery.data?.items ?? []
  const localDrop: CampusDrop = {
    id: 'local-d-block-drop', title: 'D Block Dinner Drop', destination: 'Hostel D Block · Bennett University',
    cutoff_at: new Date(appStartedAt.getTime() + 18 * 60_000).toISOString(), delivery_window: new Date(appStartedAt.getTime() + 48 * 60_000).toISOString(),
    target_participants: 20, status: 'open', participant_count: demoJoined ? 18 : 17, joined: demoJoined,
  }
  const drops = isSupabaseConfigured ? onlineDrops : [localDrop]

  return <>
    <PageHeading eyebrow={isSupabaseConfigured ? 'Campus group orders' : 'Local demo simulation'} title="Campus Drops" action={<button className="primary-button" onClick={() => {
      if (!isSupabaseConfigured) { setActionMessage('Drop creation requires a signed-in Supabase campus account.'); return }
      if (!user) { navigate('auth'); return }
      setShowCreate(!showCreate)
    }}>Create a drop <Plus size={17} /></button>} />
    {!isSupabaseConfigured && <div className="demo-banner">Simulated example only. Savings and delivery batching are not actual service capabilities.</div>}
    {dropsQuery.isLoading && <div className="loading-panel">Loading active campus drops…</div>}
    {dropsQuery.isError && <div className="backend-alert" role="alert">{dropsQuery.error.message}</div>}
    {actionError && <div className="backend-alert" role="alert">{actionError}</div>}
    {actionMessage && <div className="form-success" role="status">{actionMessage}</div>}
    {showCreate && <form className="drop-create-form" onSubmit={(event) => void createDrop(event)}>
      <label>Drop title<input name="title" required minLength={4} maxLength={80} placeholder="D Block dinner run" /></label>
      <label>Destination<input name="destination" required minLength={3} maxLength={160} placeholder="Hostel gate / common room" /></label>
      <label>Target participants<input name="target" type="number" min={2} max={200} defaultValue={5} required /></label>
      <p>Cutoff is in 30 minutes. Delivery is planned 30 minutes after cutoff. No actual delivery is booked by this prototype.</p>
      <button className="primary-button" disabled={creating}>{creating ? 'Creating…' : 'Create group drop'}</button>
    </form>}
    {drops.length === 0 && !dropsQuery.isLoading && <div className="empty-results">No open drops for your campus right now. Start one for your hostel group.</div>}
    <div className="drops-list">{drops.map((drop) => <article className="drop-row" key={drop.id}>
      <div className="drop-row-main"><span className="live-pill">{drop.status !== 'open' ? drop.status : isSupabaseConfigured ? `${Math.max(0, Math.ceil((new Date(drop.cutoff_at).getTime() - (dropsQuery.data?.checkedAt ?? appStartedAt.getTime())) / 60_000))} min to cutoff` : 'Demo cutoff'}</span><h2>{drop.title}</h2><p><MapPin size={14} />{drop.destination}</p><p><Clock3 size={14} />Delivery window {new Date(drop.delivery_window).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p></div>
      <div className="drop-row-progress"><strong><Users size={16} />{drop.participant_count} students</strong><span>Target {drop.target_participants}</span><div className="progress-track"><div style={{ width: `${Math.min(100, drop.participant_count / drop.target_participants * 100)}%` }} /></div></div>
      <button className={drop.joined ? 'outline-button' : 'primary-button'} onClick={() => {
        if (!isSupabaseConfigured) { setDemoJoined(!demoJoined); return }
        void changeParticipation(drop)
      }}>{drop.joined ? 'Leave drop' : 'Join drop'}</button>
    </article>)}</div>
    {isSupabaseConfigured && <p className="drop-disclaimer">Participant counts refresh periodically. A group drop does not place or batch a restaurant order in this release.</p>}
  </>
}

function MessView({ navigate, addToCart, foods, user }: { navigate: (v: View) => void; addToCart: (f: Food) => void; foods: Food[]; user: User | null }) {
  const [messFilter, setMessFilter] = useState('All')
  const [priceLimit, setPriceLimit] = useState(199)
  const messQuery = useQuery({
    queryKey: ['mess-menu', user?.id],
    enabled: Boolean(isSupabaseConfigured && user && supabase),
    queryFn: async () => {
      if (!user || !supabase) return null
      const { data: profile, error: profileError } = await supabase.from('profiles').select('campus_id').eq('id', user.id).single()
      if (profileError) throw new Error(`Could not load campus preference: ${profileError.message}`)
      if (!profile.campus_id) return null
      const day = new Date().toISOString().slice(0, 10)
      const { data, error } = await supabase.from('mess_menus').select('meal_type,dishes,day').eq('campus_id', profile.campus_id).eq('day', day).order('meal_type')
      if (error) throw new Error(`Could not load today's mess menu: ${error.message}`)
      return data ?? []
    },
  })
  const filtered = foods.filter((food) => food.price <= priceLimit)
    .filter((food) => messFilter === 'Veg' ? food.veg : messFilter === 'Non-veg' ? !food.veg : true)
  return (
    <>
      <PageHeading eyebrow={isSupabaseConfigured ? messQuery.isLoading ? 'Loading your campus menu…' : (messQuery.data?.length ? `Today's mess: ${messQuery.data.map((menu) => `${menu.meal_type}: ${menu.dishes.join(', ')}`).join(' · ')}` : 'No mess menu has been added for your campus today') : 'Sample mess menu · local demo'} title="Mess Escape" action={<button className="outline-button" onClick={() => navigate('hostel')}><MapPin size={16} />Nearby menu</button>} />
      {messQuery.isError && <div className="backend-alert" role="alert">{messQuery.error.message}</div>}
      <section className="mess-escape-banner"><div className="mess-bowl"><img src="https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=700&q=85" alt="Mess escape meal" /></div><div><span>Rajma again?</span><h2>We’ve got a fresher plan.</h2><p>Same budget, better variety. Alternatives under ₹199.</p></div><button className="primary-button" onClick={() => document.getElementById('mess-alternatives')?.scrollIntoView({ behavior: 'smooth' })}>Show alternatives <ArrowRight size={17} /></button></section>
      <div className="mess-controls"><div className="period-tabs"><button className={messFilter === 'All' ? 'active' : ''} onClick={() => setMessFilter('All')}>All</button><button className={messFilter === 'Veg' ? 'active' : ''} onClick={() => setMessFilter('Veg')}>Vegetarian</button><button className={messFilter === 'Non-veg' ? 'active' : ''} onClick={() => setMessFilter('Non-veg')}>Non-vegetarian</button></div><div className="price-filters">{[99,149,199].map((limit) => <button key={limit} className={priceLimit === limit ? 'active' : ''} aria-pressed={priceLimit === limit} onClick={() => setPriceLimit(limit)}>Under ₹{limit}</button>)}</div></div>
      <div id="mess-alternatives" className="hostel-grid">{filtered.map((food) => <FoodCard key={food.id} food={food} addToCart={addToCart} />)}{filtered.length === 0 && <div className="empty-results">No available dishes match those filters yet.</div>}</div>
    </>
  )
}

function CartView({ cart, setCart, total, navigate, user, onOrderPlaced }: { cart: Food[]; setCart: (f: Food[]) => void; total: number; navigate: (v: View) => void; user: User | null; onOrderPlaced: (id: string) => void }) {
  const [checked, setChecked] = useState(false)
  const [address, setAddress] = useState('')
  const [savedAddressId, setSavedAddressId] = useState<string | null>(null)
  const [coupon, setCoupon] = useState(() => {
    const pending = localStorage.getItem('kuchkhaaye.pendingCoupon') ?? ''
    localStorage.removeItem('kuchkhaaye.pendingCoupon')
    return pending
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    enabled: Boolean(isSupabaseConfigured && user && supabase && cart.length > 0),
    queryFn: async () => {
      if (!user || !supabase) return []
      const { data, error } = await supabase.from('addresses')
        .select('id,label,line,is_default')
        .eq('user_id', user.id)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw new Error(`Could not load saved addresses: ${error.message}`)
      return data ?? []
    },
  })
  const multipleRestaurants = new Set(cart.map((item) => item.restaurant)).size > 1
  const selectedAddressId = savedAddressId ?? addressesQuery.data?.find((item) => item.is_default)?.id ?? ''
  const selectedAddress = addressesQuery.data?.find((item) => item.id === selectedAddressId)
  const deliveryAddress = selectedAddress?.line ?? address
  if (cart.length === 0) return <section className="empty-cart"><div><ShoppingBag /></div><h1>Your cart is hungry</h1><p>Add something from the Campus Mode menu.</p><button className="primary-button" onClick={() => navigate('budgeter')}>Explore meals <ArrowRight size={17} /></button></section>
  const checkout = async () => {
    setError('')
    if (isSupabaseConfigured && !user) { navigate('auth'); return }
    if (isSupabaseConfigured && multipleRestaurants) { setError('Please place a separate order for each restaurant.'); return }
    if (isSupabaseConfigured && deliveryAddress.trim().length < 6) { setError('Enter your delivery address before continuing.'); return }
    if (!isSupabaseConfigured && coupon.trim() && (coupon.trim().toUpperCase() !== 'CAMPUS10' || total < 149)) {
      setError(coupon.trim().toUpperCase() !== 'CAMPUS10' ? 'That demo coupon is not valid. Try CAMPUS10.' : 'CAMPUS10 applies to demo orders of ₹149 or more.')
      return
    }
    setSubmitting(true)
    try {
      const orderId = isSupabaseConfigured
        ? await placeOrder(cart, deliveryAddress, coupon)
        : `local-${Date.now()}`
      onOrderPlaced(orderId)
      setChecked(true)
      setCart([])
      window.setTimeout(() => navigate('tracking'), 1200)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Order could not be placed.')
    } finally {
      setSubmitting(false)
    }
  }
  return (
    <>
      <PageHeading eyebrow="Demo checkout" title="Your cart" />
      {checked ? <section className="checkout-success"><div><Check /></div><h2>{isSupabaseConfigured ? 'Order placed' : 'Simulated order confirmed'}</h2><p>{isSupabaseConfigured ? 'Your order is in the restaurant queue.' : 'Local demo only. No payment or delivery request was made.'}</p></section> : (
        <div className="cart-layout"><section className="cart-items">{cart.map((item, i) => {
          return <article className="cart-item" key={`${item.id}-${i}`}><img src={item.image} alt={item.name} /><div><strong>{item.name}</strong><span>{item.restaurant}</span>{item.selectedCustomizations && item.selectedCustomizations.length > 0 && <small>{item.selectedCustomizations.map((customization) => customization.name).join(', ')}</small>}</div><b>₹{getFoodUnitPrice(item)}</b><button aria-label={`Remove ${item.name}`} onClick={() => setCart(cart.filter((_, index) => index !== i))}><X /></button></article>
        })}
          <div className="checkout-fields">{isSupabaseConfigured && multipleRestaurants && <p className="form-error" role="alert">Your cart has items from more than one restaurant. Remove items until only one restaurant remains.</p>}<label>Delivery address{isSupabaseConfigured && user && <select value={selectedAddressId} onChange={(event) => setSavedAddressId(event.target.value)}><option value="">Enter a new address</option>{addressesQuery.data?.map((saved) => <option key={saved.id} value={saved.id}>{saved.label}{saved.is_default ? ' · Default' : ''}</option>)}</select>}{selectedAddress ? <span className="selected-address-line">{selectedAddress.line}</span> : <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Hostel, block and room" disabled={!isSupabaseConfigured} />}{addressesQuery.isError && <small className="form-error">{addressesQuery.error.message}</small>}</label><label>Coupon code<input value={coupon} onChange={(event) => setCoupon(event.target.value.toUpperCase())} placeholder="Optional" /></label>{!isSupabaseConfigured && coupon.trim().toUpperCase() === 'CAMPUS10' && total >= 149 && <p className="form-success" role="status">CAMPUS10 applied · 10% off your items subtotal</p>}{error && <p className="form-error" role="alert">{error}</p>}</div>
        </section><aside className="bill-card"><h3>Bill summary</h3><div><span>Items subtotal</span><strong>₹{total}</strong></div><div><span>Delivery fee</span><strong>₹{isSupabaseConfigured ? 20 : 0}</strong></div>{isSupabaseConfigured && <div><span>Estimated tax</span><strong>₹{Math.round(total * 0.05)}</strong></div>}{!isSupabaseConfigured && coupon.trim().toUpperCase() === 'CAMPUS10' && total >= 149 && <div className="bill-discount"><span>Campus offer</span><strong>−₹{Math.round(total * 0.1)}</strong></div>}<div className="bill-total"><span>Estimated total</span><strong>₹{total + (isSupabaseConfigured ? 20 + Math.round(total * 0.05) : 0) - (!isSupabaseConfigured && coupon.trim().toUpperCase() === 'CAMPUS10' && total >= 149 ? Math.round(total * 0.1) : 0)}</strong></div><button className="primary-button full" onClick={() => void checkout()} disabled={submitting}>{submitting ? 'Placing order…' : isSupabaseConfigured ? 'Place order' : 'Place simulated order'} <ArrowRight size={17} /></button><p>{isSupabaseConfigured ? 'Payment collection is not enabled. This order will be created as unpaid.' : 'Demo only. No payment or delivery request will be made.'}</p></aside></div>
      )}
    </>
  )
}

function OrderHistoryView({ navigate, user, onSelect, onReorder }: { navigate: (v: View) => void; user: User | null; onSelect: (id: string) => void; onReorder: (items: PastOrderLine[]) => void }) {
  const ordersQuery = useQuery({
    queryKey: ['orders', user?.id],
    enabled: Boolean(user && supabase),
    queryFn: async () => {
      if (!user || !supabase) return []
      const { data, error } = await supabase.from('orders')
        .select('id,status,total,created_at,order_items(item_name,quantity,menu_item_id,customizations)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
      if (error) throw new Error(`Could not load your order history: ${error.message}`)
      return data ?? []
    },
  })

  if (!isSupabaseConfigured) return <><PageHeading eyebrow="Local demo mode" title="Order history" /><div className="demo-banner">Local checkout is simulated and does not create persisted orders. Connect Supabase to save real order records.</div><button className="primary-button" onClick={() => navigate('home')}>Explore the menu <ArrowRight size={17} /></button></>
  if (!user) return <><PageHeading eyebrow="Your account" title="Order history" /><div className="empty-results">Sign in to view your orders.</div><button className="primary-button" onClick={() => navigate('auth')}>Sign in <ArrowRight size={17} /></button></>
  if (ordersQuery.isLoading) return <div className="loading-panel">Loading your orders…</div>
  if (ordersQuery.isError) return <div className="backend-alert" role="alert">{ordersQuery.error.message}</div>
  const orders = ordersQuery.data ?? []
  return <><PageHeading eyebrow="Your past orders" title="Order history" />{orders.length === 0 ? <div className="empty-results">No orders yet. Your first campus meal is a few taps away.</div> : <div className="order-list">{orders.map((order) => <article className="order-row" key={order.id}><div className="order-icon"><ShoppingBag /></div><div><strong>{order.order_items.map((line) => {
    const options = getCustomizationNames(line.customizations)
    return `${line.quantity}× ${line.item_name}${options.length ? ` (${options.join(', ')})` : ''}`
  }).join(', ')}</strong><span>{new Date(order.created_at).toLocaleString()} · {order.status.replaceAll('_',' ')}</span></div><b>₹{order.total.toLocaleString('en-IN')}</b><div className="order-actions"><button className="outline-button" onClick={() => onSelect(order.id)}>Track order</button><button className="outline-button" onClick={() => onReorder(order.order_items)}>Reorder</button></div></article>)}</div>}</>
}

function TrackingView({ navigate, orderId }: { navigate: (v: View) => void; orderId: string | null }) {
  const [status, setStatus] = useState('placed')
  const [history, setHistory] = useState<{ status: string; created_at: string }[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    const client = supabase
    if (!client || !orderId || orderId.startsWith('local-')) return
    let active = true
    const loadOrder = async () => {
      const { data: order, error: orderError } = await client.from('orders').select('status').eq('id', orderId).single()
      if (orderError) { if (active) setError(`Could not load order: ${orderError.message}`); return }
      const { data: events, error: historyError } = await client.from('order_status_history').select('status,created_at').eq('order_id', orderId).order('created_at')
      if (historyError) { if (active) setError(`Could not load order updates: ${historyError.message}`); return }
      if (active) { setStatus(order.status); setHistory(events ?? []) }
    }
    void loadOrder()
    const channel = client.channel(`order-tracking-${orderId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` }, (event) => {
        const nextStatus = event.new.status
        if (typeof nextStatus === 'string') setStatus(nextStatus)
        void loadOrder()
      })
      .subscribe((subscriptionStatus) => {
        if (subscriptionStatus === 'CHANNEL_ERROR' && active) setError('Live order updates are unavailable. Refresh to check the latest status.')
      })
    return () => { active = false; void client.removeChannel(channel) }
  }, [orderId])

  const statuses = ['placed','confirmed','preparing','ready_for_pickup','out_for_delivery','delivered']
  const labels = ['Placed','Confirmed','Preparing','Ready for pickup','Out for delivery','Delivered']
  const currentStep = statuses.indexOf(status)
  const isLocal = !orderId || orderId.startsWith('local-')
  return <><PageHeading eyebrow={isLocal ? 'Local demo · no delivery integration' : `Order ${orderId.slice(0, 8)}`} title={isLocal ? 'Simulated order' : 'Order tracking'} />
    {error && <div className="backend-alert" role="alert">{error}</div>}
    {isLocal ? <div className="demo-banner">Local demo order only. No restaurant, payment processor, courier, GPS or live order updates are connected.</div> : null}
    <section className="tracking-card">{!isLocal && status !== 'cancelled' && status !== 'delivered' && <div className="tracking-map"><MapPin /><p>Order location is not available</p></div>}
      <div className="tracking-status"><span>{status === 'cancelled' ? 'Order cancelled' : isLocal ? 'No delivery estimate in demo mode' : 'Order status updates via Supabase Realtime'}</span><h2>{status === 'cancelled' ? 'This order was cancelled' : labels[Math.max(0, currentStep)]}</h2>
        <div className="tracking-steps">{labels.map((label, index) => <div key={label} className={index <= currentStep && status !== 'cancelled' ? 'done' : ''}><b>{index < currentStep && status !== 'cancelled' ? <Check /> : index + 1}</b><span>{label}</span></div>)}</div>
        {!isLocal && (status === 'placed' || status === 'confirmed') && <button className="outline-button" onClick={async () => {
          const client = supabase
          if (!client || !orderId) return
          const { error: cancelError } = await client.rpc('update_order_status', { p_order_id: orderId, p_status: 'cancelled' })
          if (cancelError) setError(`Could not cancel order: ${cancelError.message}`)
          else setStatus('cancelled')
        }}>Cancel order</button>}
        {history.length > 0 && <div className="order-history">{history.map((event) => <p key={`${event.status}-${event.created_at}`}><Check size={14} />{event.status.replaceAll('_', ' ')} <time>{new Date(event.created_at).toLocaleString()}</time></p>)}</div>}
        <button className="outline-button" onClick={() => navigate('home')}>Back to home</button>
      </div>
    </section>
  </>
}

const authSchema = z.object({
  fullName: z.string().trim().max(80).optional(),
  email: z.string().trim().email('Enter a valid email address.').or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
})
type AuthValues = z.infer<typeof authSchema>

function NotificationsView({ user, notifications, loading, error, navigate, onMarkRead, onMarkAllRead }: {
  user: User | null
  notifications: NotificationRow[]
  loading: boolean
  error: string
  navigate: (view: View) => void
  onMarkRead: (id: string) => void
  onMarkAllRead: () => void
}) {
  return <>
    <PageHeading
      eyebrow={user ? 'Updates for your account' : 'Account updates'}
      title="Notifications"
      action={notifications.some((item) => !item.read_at) ? <button className="outline-button" onClick={onMarkAllRead}>Mark all as read</button> : undefined}
    />
    {!isSupabaseConfigured && <div className="demo-banner">Notifications need a connected Supabase account. Local demo orders do not create account notifications.</div>}
    {isSupabaseConfigured && !user && <section className="empty-results"><p>Sign in to see order and account updates.</p><button className="primary-button" onClick={() => navigate('auth')}>Sign in <ArrowRight size={17} /></button></section>}
    {loading && <div className="loading-panel">Loading your notifications…</div>}
    {error && <div className="backend-alert" role="alert">{error}</div>}
    {user && !loading && !error && notifications.length === 0 && <div className="empty-results">You’re all caught up. Order updates will appear here.</div>}
    {user && notifications.length > 0 && <div className="notification-list">{notifications.map((item) => <article className={`notification-row ${item.read_at ? 'is-read' : 'is-unread'}`} key={item.id}>
      <div className="notification-icon"><Bell size={18} /></div>
      <div className="notification-copy"><strong>{item.title}</strong><p>{item.body}</p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></div>
      {!item.read_at && <button className="outline-button" onClick={() => onMarkRead(item.id)}>Mark read</button>}
    </article>)}</div>}
  </>
}

function AuthView({ onSuccess }: { onSuccess: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(() => new URLSearchParams(window.location.search).get('mode') === 'reset' ? 'reset' : 'login')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { register, handleSubmit, trigger, getValues, formState: { errors, isSubmitting } } = useForm<AuthValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { fullName: '', email: '', password: '' },
  })

  const submit = handleSubmit(async (values) => {
    setMessage('')
    setError('')
    if (mode !== 'reset' && !z.string().trim().email().safeParse(values.email).success) {
      setError('Enter a valid email address.')
      return
    }
    if (!supabase) { setError(configError ?? 'Authentication requires Supabase configuration. Local demo mode has no account system.'); return }
    if (mode === 'reset') {
      const { error: updateError } = await supabase.auth.updateUser({ password: values.password })
      if (updateError) { setError(updateError.message); return }
      setMessage('Password updated. You can now continue.')
      onSuccess()
      return
    }
    const result = mode === 'signup'
      ? await supabase.auth.signUp({ email: values.email, password: values.password, options: { data: { full_name: values.fullName?.trim() ?? '' } } })
      : await supabase.auth.signInWithPassword({ email: values.email, password: values.password })
    if (result.error) { setError(result.error.message); return }
    if (mode === 'signup' && !result.data.session) setMessage('Check your email to confirm your new account, then sign in.')
    else onSuccess()
  })

  const resetPassword = async () => {
    setError('')
    setMessage('')
    const validEmail = await trigger('email')
    if (!validEmail) return
    const email = getValues('email')
    if (!supabase) { setError('Password reset requires an online Supabase account.'); return }
    if (!z.string().trim().email().safeParse(email).success) { setError('Enter a valid email address.'); return }
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth` })
    if (resetError) setError(resetError.message)
    else setMessage('If an account exists for that email, a password reset link has been sent.')
  }

  return <section className="auth-page"><div className="auth-mark"><UtensilsCrossed /></div><span className="eyebrow">KuchKhaaye account</span><h1>{mode === 'login' ? 'Welcome back' : mode === 'reset' ? 'Choose a new password' : 'Join your campus'}</h1><p className="auth-intro">{mode === 'reset' ? 'Choose a new password for your account.' : 'Sign in to save your profile and place orders with your campus.'}</p>
    {!isSupabaseConfigured && <div className="demo-banner">Account features are unavailable in local demo mode. Configure Supabase to enable secure sign-in.</div>}
    <form onSubmit={(event) => void submit(event)} noValidate>
      {mode === 'signup' && <label>Full name<input {...register('fullName')} placeholder="Your name" autoComplete="name" />{errors.fullName && <small className="form-error">{errors.fullName.message}</small>}</label>}
      {mode !== 'reset' && <label>Email<input {...register('email')} type="email" placeholder="you@college.edu" autoComplete="email" />{errors.email && <small className="form-error">{errors.email.message}</small>}</label>}
      <label>{mode === 'reset' ? 'New password' : 'Password'}<input {...register('password')} type="password" placeholder="At least 8 characters" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />{errors.password && <small className="form-error">{errors.password.message}</small>}</label>
      {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
      <button className="primary-button full" disabled={isSubmitting || !isSupabaseConfigured}>{isSubmitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'reset' ? 'Update password' : 'Create account'} <ArrowRight size={17} /></button>
    </form>
    {mode === 'login' && <button className="text-button reset-link" onClick={() => void resetPassword()}>Forgot password?</button>}
    {mode !== 'reset' && <p className="auth-switch">{mode === 'login' ? 'New to KuchKhaaye?' : 'Already have an account?'} <button onClick={() => { setError(''); setMessage(''); setMode(mode === 'login' ? 'signup' : 'login') }}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p>}
    <div className="auth-note">Never enter or store payment card details here.</div>
  </section>
}

function ProfileView({ user, navigate, onLocationUpdated, signOut }: { user: User | null; navigate: (v: View) => void; onLocationUpdated: () => Promise<void>; signOut: () => Promise<void> }) {
  const profileQuery = useQuery({
    queryKey: ['profile', user?.id],
    enabled: Boolean(user && supabase),
    queryFn: async () => {
      if (!user || !supabase) return null
      const [profileResult, campusesResult, hostelsResult, addressesResult] = await Promise.all([
        supabase.from('profiles').select('full_name,role,campus_id,hostel_id,room,dietary_preferences,monthly_food_budget').eq('id', user.id).single(),
        supabase.from('campuses').select('id,name,city').order('name'),
        supabase.from('hostels').select('id,campus_id,name').order('name'),
        supabase.from('addresses').select('id,label,line,is_default,hostel_id,room').eq('user_id', user.id).order('is_default', { ascending: false }).order('created_at', { ascending: false }),
      ])
      if (profileResult.error) throw new Error(`Could not load profile: ${profileResult.error.message}`)
      if (campusesResult.error) throw new Error(`Could not load campuses: ${campusesResult.error.message}`)
      if (hostelsResult.error) throw new Error(`Could not load hostels: ${hostelsResult.error.message}`)
      if (addressesResult.error) throw new Error(`Could not load saved addresses: ${addressesResult.error.message}`)
      return { profile: profileResult.data, campuses: campusesResult.data ?? [], hostels: hostelsResult.data ?? [], addresses: addressesResult.data ?? [] }
    },
  })
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [selectedCampus, setSelectedCampus] = useState('')
  const [addressMessage, setAddressMessage] = useState('')
  const [addressError, setAddressError] = useState('')

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user) return
    setSaveMessage('')
    setSaveError('')
    const formData = new FormData(event.currentTarget)
    const budget = Number(formData.get('monthlyFoodBudget'))
    if (!Number.isInteger(budget) || budget < 0 || budget > 100000) { setSaveError('Monthly budget must be between ₹0 and ₹100,000.'); return }
    const dietary = formData.getAll('dietary').map(String)
    const campusId = String(formData.get('campusId') || '') || null
    const hostelId = String(formData.get('hostelId') || '') || null
    const chosenHostel = profileQuery.data?.hostels.find((hostel) => hostel.id === hostelId)
    if (chosenHostel && chosenHostel.campus_id !== campusId) { setSaveError('Choose a hostel that belongs to the selected campus.'); return }
    const { error } = await supabase.from('profiles').update({
      full_name: String(formData.get('fullName')).trim(),
      campus_id: campusId,
      hostel_id: hostelId,
      room: String(formData.get('room')).trim() || null,
      dietary_preferences: dietary,
      monthly_food_budget: budget,
    }).eq('id', user.id)
    if (error) { setSaveError(`Profile could not be saved: ${error.message}`); return }
    await onLocationUpdated()
    const budgetResult = await supabase.from('student_budgets').upsert({ user_id: user.id, monthly_limit: budget }, { onConflict: 'user_id' })
    if (budgetResult.error) { setSaveError(`Profile saved, but budget could not be saved: ${budgetResult.error.message}`); return }
    setSaveMessage('Profile and budget saved.')
    await profileQuery.refetch()
  }

  const saveAddress = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user || !profileQuery.data) return
    const form = event.currentTarget
    const formData = new FormData(form)
    const label = String(formData.get('addressLabel')).trim()
    const line = String(formData.get('addressLine')).trim()
    if (label.length < 2 || line.length < 6) {
      setAddressError('Add a short label and a complete delivery address.')
      setAddressMessage('')
      return
    }
    setAddressError('')
    setAddressMessage('')
    const { data: savedAddress, error } = await supabase.from('addresses').insert({
      user_id: user.id,
      label,
      line,
      campus_id: profileQuery.data.profile.campus_id,
      hostel_id: profileQuery.data.profile.hostel_id,
      room: profileQuery.data.profile.room,
      is_default: false,
    }).select('id').single()
    if (error) {
      setAddressError(`Address could not be saved: ${error.message}`)
      return
    }
    const { error: defaultError } = await supabase.rpc('set_default_address', { p_address_id: savedAddress.id })
    if (defaultError) {
      setAddressError(`Address saved, but could not be set as default: ${defaultError.message}`)
      await profileQuery.refetch()
      return
    }
    form.reset()
    setAddressMessage('Address saved and set as your default delivery location.')
    await profileQuery.refetch()
  }

  const setDefaultAddress = async (id: string) => {
    if (!supabase) return
    const { error } = await supabase.rpc('set_default_address', { p_address_id: id })
    if (error) {
      setAddressError(`Could not change your default address: ${error.message}`)
      return
    }
    setAddressError('')
    setAddressMessage('Default delivery address updated.')
    await profileQuery.refetch()
  }

  const deleteAddress = async (id: string) => {
    if (!supabase || !user || !profileQuery.data) return
    const addresses = profileQuery.data.addresses
    const address = addresses.find((item) => item.id === id)
    const replacement = address?.is_default ? addresses.find((item) => item.id !== id) : undefined
    if (replacement) {
      const { error: defaultError } = await supabase.rpc('set_default_address', { p_address_id: replacement.id })
      if (defaultError) {
        setAddressError(`Could not choose a replacement default address: ${defaultError.message}`)
        return
      }
    }
    const { error } = await supabase.from('addresses').delete().eq('id', id).eq('user_id', user.id)
    if (error) {
      setAddressError(`Address could not be deleted: ${error.message}`)
      return
    }
    setAddressError('')
    setAddressMessage('Saved address removed.')
    await profileQuery.refetch()
  }

  if (!user) return <><PageHeading eyebrow="Local demo account" title="My profile" /><div className="demo-banner">No user account is signed in. Your shopping cart and budget are stored only in this browser.</div></>
  if (profileQuery.isLoading) return <div className="loading-panel">Loading your profile…</div>
  if (profileQuery.isError || !profileQuery.data) return <div className="backend-alert" role="alert">{profileQuery.error?.message ?? 'Profile was not found. Run the Supabase database migrations first.'}</div>
  const { profile, addresses, hostels } = profileQuery.data
  const displayName = profile.full_name || user.email || 'Student'
  return <>
    <PageHeading eyebrow="Account and campus preferences" title="My profile" action={<div className="profile-actions"><button className="outline-button" onClick={() => navigate('orders')}>My orders</button><button className="outline-button" onClick={() => void signOut()}>Sign out</button></div>} />
    <section className="profile-card"><div className="profile-avatar">{displayName.slice(0, 2).toUpperCase()}</div><div><h2>{displayName}</h2><p>{user.email} · {profile.role.replace('_', ' ')}</p></div></section>
    <form className="profile-form" onSubmit={(event) => void saveProfile(event)}>
      <label>Full name<input name="fullName" defaultValue={profile.full_name} required maxLength={80} /></label>
      <label>Campus<select name="campusId" value={selectedCampus || profile.campus_id || ''} onChange={(event) => setSelectedCampus(event.target.value)}><option value="">Choose a campus</option>{profileQuery.data.campuses.map((campus) => <option key={campus.id} value={campus.id}>{campus.name} · {campus.city}</option>)}</select></label>
      <label>Hostel<select name="hostelId" defaultValue={profile.hostel_id ?? ''}><option value="">Choose a hostel</option>{profileQuery.data.hostels.filter((hostel) => (selectedCampus || profile.campus_id) === hostel.campus_id).map((hostel) => <option key={hostel.id} value={hostel.id}>{hostel.name}</option>)}</select></label>
      <label>Hostel / room<input name="room" defaultValue={profile.room ?? ''} placeholder="D Block · Room 204" /></label>
      <label>Monthly food budget (₹)<input name="monthlyFoodBudget" type="number" min="0" max="100000" defaultValue={profile.monthly_food_budget} required /></label>
      <fieldset><legend>Dietary preferences</legend>{['vegetarian','vegan','non_vegetarian','egg'].map((option) => <label className="checkbox-label" key={option}><input type="checkbox" name="dietary" value={option} defaultChecked={profile.dietary_preferences.includes(option)} />{option.replace('_', ' ')}</label>)}</fieldset>
      {saveError && <p className="form-error" role="alert">{saveError}</p>}{saveMessage && <p className="form-success" role="status">{saveMessage}</p>}
      <button className="primary-button" type="submit">Save profile</button>
    </form>
    <section className="saved-addresses">
      <div className="saved-addresses-heading"><div><span className="eyebrow">Delivery details</span><h2>Saved addresses</h2></div><span>{addresses.length} saved</span></div>
      {addressError && <p className="form-error" role="alert">{addressError}</p>}
      {addressMessage && <p className="form-success" role="status">{addressMessage}</p>}
      {addresses.length === 0 && <p className="empty-addresses">Add a hostel or campus address to make checkout quicker.</p>}
      <div className="saved-address-list">{addresses.map((address) => <article className="saved-address-card" key={address.id}>
        <div><strong>{address.label}</strong>{address.is_default && <span className="default-address-badge">Default</span>}<p>{address.line}</p>{(address.room || hostels.find((hostel) => hostel.id === address.hostel_id)?.name) && <small>{[hostels.find((hostel) => hostel.id === address.hostel_id)?.name, address.room].filter(Boolean).join(' · ')}</small>}</div>
        <div className="saved-address-actions">{!address.is_default && <button className="outline-button" onClick={() => void setDefaultAddress(address.id)}>Set default</button>}<button className="address-delete" onClick={() => void deleteAddress(address.id)} aria-label={`Remove ${address.label} address`}><X size={16} /></button></div>
      </article>)}</div>
      <form className="address-form" onSubmit={(event) => void saveAddress(event)}>
        <label>Address label<input name="addressLabel" required minLength={2} maxLength={40} placeholder="Hostel, home, library…" /></label>
        <label>Delivery address<input name="addressLine" required minLength={6} maxLength={240} placeholder="Building, block, gate or landmark" /></label>
        <button className="primary-button" type="submit"><Plus size={16} />Save address</button>
        <small>Campus, hostel and room details are taken from your profile.</small>
      </form>
    </section>
  </>
}

export default App
