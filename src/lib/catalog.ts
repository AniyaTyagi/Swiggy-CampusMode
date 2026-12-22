import { isSupabaseConfigured, supabase } from './supabase'
import { rankRecommendations } from './recommendation'
import { groupCartItems } from './cart'
import { liveItemsToFoods, searchSwiggy } from './swiggyLive'

export type FoodCustomization = {
  id: string
  name: string
  additionalPrice: number
  required: boolean
}

export type Food = {
  id: string
  name: string
  description?: string
  restaurant: string
  restaurantId?: string
  restaurantDescription?: string
  restaurantImage?: string
  restaurantOpen?: boolean
  restaurantDistanceKm?: number
  restaurantIsFictional?: boolean
  cuisine: string
  category?: string
  price: number
  rating: number
  time: number
  image: string
  veg: boolean
  spicy: boolean
  tags: string[]
  reason: string
  available: boolean
  customizations?: FoodCustomization[]
  selectedCustomizations?: FoodCustomization[]
  /** 'swiggy' items come from the live Swiggy MCP menu: read-only, never added to our cart. */
  source?: 'catalog' | 'swiggy'
}

export type RestaurantDiscoveryFilters = {
  search: string
  cuisine: string | null
  minRating: number
  maxDeliveryMinutes: number | null
  maxPrice: number | null
  vegetarianOnly: boolean
  offersOnly: boolean
  campusDealsOnly: boolean
  sortBy: 'relevance' | 'rating' | 'delivery' | 'price_low' | 'price_high'
}

export type RestaurantDishSuggestion = {
  id: string
  name: string
  price: number
  restaurant: string
  cuisine: string
}

export type RestaurantDiscoveryRestaurant = {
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
  minPrice: number
  maxPrice: number
  isPureVeg: boolean
  hasCampusDeal: boolean
  hasOffer: boolean
  matchingDishes: RestaurantDishSuggestion[]
}

export type RestaurantDiscoveryPage = {
  items: RestaurantDiscoveryRestaurant[]
  page: number
  totalCount: number
}

export const RESTAURANT_PAGE_SIZE = 8

const demoFoodSeeds: Food[] = [
  { id: '50000000-0000-4000-8000-000000000001', restaurantId: '30000000-0000-4000-8000-000000000001', name: 'Paneer Tikka Roll', restaurant: 'The Rolling Pin', restaurantDescription: 'Campus-favourite wraps made fresh to order.', restaurantImage: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Student favourites', price: 129, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['spicy','filling','lunch','dinner','campus-deal'], reason: 'Fits your budget and packs a spicy, filling punch', available: true, restaurantOpen: true, restaurantDistanceKm: 0.8, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000002', restaurantId: '30000000-0000-4000-8000-000000000002', name: 'Loaded Masala Maggi', restaurant: 'Noodle Nest', restaurantDescription: 'Comfort bowls and quick student meals.', restaurantImage: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85', cuisine: 'Street Food', category: 'Quick bites', price: 89, rating: 4.4, time: 18, image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['spicy','quick','snacks','midnight'], reason: 'Best value: quick, comforting and budget-friendly', available: true, restaurantOpen: true, restaurantDistanceKm: 0.5, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000003', restaurantId: '30000000-0000-4000-8000-000000000003', name: 'Chicken Keema Pav', restaurant: 'Bombay Bites', restaurantDescription: 'Mumbai-inspired favourites for hungry students.', restaurantImage: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', cuisine: 'Maharashtrian', category: 'Mumbai classics', price: 149, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: false, spicy: true, tags: ['spicy','protein','dinner'], reason: 'A spicy, protein-rich meal at a student-friendly price', available: true, restaurantOpen: true, restaurantDistanceKm: 1.1, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000004', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Rajma Rice Bowl', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Daily bowls', price: 119, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['comfort','filling','lunch','dinner','campus-deal'], reason: 'Homestyle comfort with room left in your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000005', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Peri Peri Chicken Bowl', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Grill bowls', price: 189, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: false, spicy: true, tags: ['spicy','protein','dinner','midnight'], reason: 'Protein-rich and highly rated for late study sessions', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000006', restaurantId: '30000000-0000-4000-8000-000000000001', name: 'Aloo Tikki Wrap', restaurant: 'The Rolling Pin', restaurantDescription: 'Campus-favourite wraps made fresh to order.', restaurantImage: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Student favourites', price: 99, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['quick','snacks','campus-deal'], reason: 'A quick campus favourite', available: true, restaurantOpen: true, restaurantDistanceKm: .8, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000007', restaurantId: '30000000-0000-4000-8000-000000000001', name: 'Achari Paneer Kathi Roll', restaurant: 'The Rolling Pin', restaurantDescription: 'Campus-favourite wraps made fresh to order.', restaurantImage: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Student favourites', price: 159, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['spicy','filling','lunch'], reason: 'A filling campus favourite', available: true, restaurantOpen: true, restaurantDistanceKm: .8, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000008', restaurantId: '30000000-0000-4000-8000-000000000001', name: 'Chole Kulcha Combo', restaurant: 'The Rolling Pin', restaurantDescription: 'Campus-favourite wraps made fresh to order.', restaurantImage: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Student favourites', price: 139, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1626132647523-66f5bf380027?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['filling','lunch'], reason: 'A hearty North Indian classic', available: true, restaurantOpen: true, restaurantDistanceKm: .8, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000009', restaurantId: '30000000-0000-4000-8000-000000000002', name: 'Chilli Garlic Hakka Noodles', restaurant: 'Noodle Nest', restaurantDescription: 'Comfort bowls and quick student meals.', restaurantImage: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85', cuisine: 'Street Food', category: 'Quick bites', price: 129, rating: 4.4, time: 18, image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['spicy','quick','lunch'], reason: 'Wok-tossed, quick and satisfying', available: true, restaurantOpen: true, restaurantDistanceKm: .5, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000010', restaurantId: '30000000-0000-4000-8000-000000000002', name: 'Veg Manchurian Rice Bowl', restaurant: 'Noodle Nest', restaurantDescription: 'Comfort bowls and quick student meals.', restaurantImage: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85', cuisine: 'Street Food', category: 'Quick bites', price: 159, rating: 4.4, time: 18, image: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['filling','dinner'], reason: 'A comforting Indo-Chinese bowl', available: true, restaurantOpen: true, restaurantDistanceKm: .5, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000011', restaurantId: '30000000-0000-4000-8000-000000000002', name: 'Schezwan Paneer Maggi', restaurant: 'Noodle Nest', restaurantDescription: 'Comfort bowls and quick student meals.', restaurantImage: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85', cuisine: 'Street Food', category: 'Quick bites', price: 119, rating: 4.4, time: 18, image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['spicy','quick','midnight'], reason: 'Late-night comfort with a spicy kick', available: true, restaurantOpen: true, restaurantDistanceKm: .5, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000012', restaurantId: '30000000-0000-4000-8000-000000000003', name: 'Mumbai Vada Pav', restaurant: 'Bombay Bites', restaurantDescription: 'Mumbai-inspired favourites for hungry students.', restaurantImage: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', cuisine: 'Maharashtrian', category: 'Mumbai classics', price: 59, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['quick','snacks','campus-deal'], reason: 'Mumbai street food at student prices', available: true, restaurantOpen: true, restaurantDistanceKm: 1.1, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000013', restaurantId: '30000000-0000-4000-8000-000000000003', name: 'Kolhapuri Misal Pav', restaurant: 'Bombay Bites', restaurantDescription: 'Mumbai-inspired favourites for hungry students.', restaurantImage: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', cuisine: 'Maharashtrian', category: 'Mumbai classics', price: 119, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['spicy','filling','breakfast'], reason: 'A bold, filling Maharashtrian classic', available: true, restaurantOpen: true, restaurantDistanceKm: 1.1, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000014', restaurantId: '30000000-0000-4000-8000-000000000003', name: 'Pav Bhaji', restaurant: 'Bombay Bites', restaurantDescription: 'Mumbai-inspired favourites for hungry students.', restaurantImage: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', cuisine: 'Maharashtrian', category: 'Mumbai classics', price: 149, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['filling','dinner'], reason: 'Comforting buttery bhaji with toasted pav', available: true, restaurantOpen: true, restaurantDistanceKm: 1.1, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000015', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Chole Chawal', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Daily bowls', price: 129, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['comfort','filling','campus-deal'], reason: 'A homestyle favourite with room in your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000016', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Dal Makhani Rice Bowl', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Daily bowls', price: 169, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['comfort','dinner'], reason: 'Slow-cooked comfort for a long study day', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000017', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Paneer Butter Masala Bowl', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Daily bowls', price: 189, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['filling','dinner'], reason: 'Paneer in a rich tomato gravy with rice', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000018', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Tandoori Veg Grain Bowl', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Grill bowls', price: 169, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['healthy','lunch','campus-deal'], reason: 'Fresh vegetables and grains for an easy meal', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000019', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Butter Chicken Rice Bowl', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Grill bowls', price: 229, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: false, spicy: false, tags: ['protein','dinner'], reason: 'A filling, protein-rich campus meal', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000020', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Masala Fries', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Grill bowls', price: 89, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=700&q=85', veg: true, spicy: true, tags: ['quick','snacks','midnight'], reason: 'Crispy, seasoned and made for sharing', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000021', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Veg Dum Biryani', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Daily bowls', price: 159, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['filling','lunch','dinner'], reason: 'Fragrant basmati with warming spices', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000022', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Chicken Dum Biryani', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Daily bowls', price: 209, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=700&q=85', veg: false, spicy: false, tags: ['protein','filling','dinner'], reason: 'Slow-cooked biryani for a hearty dinner', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000023', restaurantId: '30000000-0000-4000-8000-000000000003', name: 'Cutting Chai', description: 'Strong Mumbai-style adrak chai served in a small glass.', restaurant: 'Bombay Bites', restaurantDescription: 'Mumbai-inspired favourites for hungry students.', restaurantImage: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', cuisine: 'Maharashtrian', category: 'Stall favourites', price: 29, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['beverage','chai','hot','quick','snacks','evening','campus-deal'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.1, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000024', restaurantId: '30000000-0000-4000-8000-000000000003', name: 'Jalebi with Rabri', description: 'Crisp hot jalebi with thick sweet rabri.', restaurant: 'Bombay Bites', restaurantDescription: 'Mumbai-inspired favourites for hungry students.', restaurantImage: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85', cuisine: 'Maharashtrian', category: 'Stall favourites', price: 79, rating: 4.7, time: 28, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['sweet','dessert','hot','filling','evening'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.1, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000025', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Gulab Jamun (2 pcs)', description: 'Soft khoya dumplings soaked in warm cardamom syrup.', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Desserts', price: 59, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['sweet','dessert','comfort','campus-deal'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000026', restaurantId: '30000000-0000-4000-8000-000000000004', name: 'Gajar Halwa', description: 'Slow-cooked carrot halwa with ghee and nuts.', restaurant: 'Daawat Daily', restaurantDescription: 'Homestyle bowls, made with care.', restaurantImage: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Desserts', price: 89, rating: 4.5, time: 22, image: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['sweet','dessert','comfort','filling'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.4, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000027', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Cold Coffee', description: 'Thick chilled coffee blended with milk and ice.', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Cafe corner', price: 99, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['beverage','coffee','cold','midnight','quick'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000028', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Chocolate Brownie with Ice Cream', description: 'Warm eggless brownie with vanilla ice cream and chocolate sauce.', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Cafe corner', price: 129, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['sweet','dessert','chocolate','ice-cream','midnight'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000029', restaurantId: '30000000-0000-4000-8000-000000000005', name: 'Oreo Shake', description: 'Creamy milkshake blended with Oreo cookies.', restaurant: 'Campus Grill', restaurantDescription: 'Grilled bowls and late-night fuel.', restaurantImage: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85', cuisine: 'Continental', category: 'Cafe corner', price: 119, rating: 4.8, time: 26, image: 'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['beverage','shake','sweet','chocolate','cold'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: 1.7, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000030', restaurantId: '30000000-0000-4000-8000-000000000001', name: 'Mango Lassi', description: 'Thick chilled yoghurt lassi with sweet mango.', restaurant: 'The Rolling Pin', restaurantDescription: 'Campus-favourite wraps made fresh to order.', restaurantImage: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Cool drinks', price: 69, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['beverage','lassi','sweet','cold','campus-deal'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: .8, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000031', restaurantId: '30000000-0000-4000-8000-000000000001', name: 'Fresh Lime Soda', description: 'Tangy fresh lime soda over ice with plain or salted options.', restaurant: 'The Rolling Pin', restaurantDescription: 'Campus-favourite wraps made fresh to order.', restaurantImage: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85', cuisine: 'North Indian', category: 'Cool drinks', price: 49, rating: 4.6, time: 24, image: 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['beverage','soda','cold','quick','snacks'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: .8, restaurantIsFictional: true },
  { id: '50000000-0000-4000-8000-000000000032', restaurantId: '30000000-0000-4000-8000-000000000002', name: 'Kulhad Masala Chai', description: 'Masala chai served in a clay kulhad.', restaurant: 'Noodle Nest', restaurantDescription: 'Comfort bowls and quick student meals.', restaurantImage: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85', cuisine: 'Street Food', category: 'Hot drinks', price: 39, rating: 4.4, time: 18, image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=700&q=85', veg: true, spicy: false, tags: ['beverage','chai','hot','snacks','evening','midnight'], reason: 'A sweet or cool pick that fits your budget', available: true, restaurantOpen: true, restaurantDistanceKm: .5, restaurantIsFictional: true },
]

export const demoFoods = demoFoodSeeds.map((food) => ({
  ...food,
  customizations: food.id === '50000000-0000-4000-8000-000000000001'
    ? [{ id: 'demo-extra-paneer', name: 'Extra paneer', additionalPrice: 35, required: false }]
    : food.id === '50000000-0000-4000-8000-000000000002'
      ? [
        { id: 'demo-extra-cheese', name: 'Add extra cheese', additionalPrice: 25, required: false },
        { id: 'demo-extra-vegetables', name: 'Add extra vegetables', additionalPrice: 20, required: false },
      ]
      : [],
}))

type CatalogRow = {
  id: string
  category: { name: string } | null
  name: string
  description: string
  price: number
  image_url: string | null
  dietary_type: string
  tags: string[]
  is_available: boolean
  customizations: { id: string; name: string; additional_price: number; is_required: boolean }[] | null
  restaurant: {
    id: string
    name: string
    description: string
    cuisine: string
    rating: number
    average_delivery_minutes: number
    image_url: string | null
    is_open: boolean
    is_fictional: boolean
    distance_km: number
  }
}

function mapCatalogRow(item: CatalogRow): Food {
  return {
    id: item.id,
    restaurantId: item.restaurant.id,
    name: item.name,
    description: item.description,
    restaurant: item.restaurant.name,
    restaurantDescription: item.restaurant.description,
    restaurantImage: item.restaurant.image_url ?? undefined,
    restaurantOpen: item.restaurant.is_open,
    restaurantDistanceKm: Number(item.restaurant.distance_km),
    restaurantIsFictional: item.restaurant.is_fictional,
    cuisine: item.restaurant.cuisine,
    category: item.category?.name,
    price: item.price,
    rating: Number(item.restaurant.rating),
    time: item.restaurant.average_delivery_minutes,
    image: item.image_url ?? item.restaurant.image_url ?? '',
    veg: ['vegetarian', 'vegan'].includes(item.dietary_type),
    spicy: item.tags.includes('spicy'),
    tags: item.tags,
    reason: `${item.restaurant.name} · ${item.restaurant.cuisine}`,
    available: item.is_available && item.restaurant.is_open,
    customizations: (item.customizations ?? []).map((customization) => ({
      id: customization.id,
      name: customization.name,
      additionalPrice: customization.additional_price,
      required: customization.is_required,
    })),
  }
}

export async function fetchCatalog(): Promise<Food[]> {
  if (!isSupabaseConfigured || !supabase) return demoFoods
  const { data, error } = await supabase
    .from('menu_items')
    .select('id,name,description,price,image_url,dietary_type,tags,is_available,category:menu_categories(name),customizations:item_customizations(id,name,additional_price,is_required),restaurant:restaurants!inner(id,name,description,cuisine,rating,average_delivery_minutes,image_url,is_open,is_fictional,distance_km)')
    .order('name')
  if (error) throw new Error(`Could not load the restaurant menu: ${error.message}`)
  return ((data ?? []) as unknown as CatalogRow[]).map(mapCatalogRow)
}

type RestaurantDiscoveryRow = {
  id: string
  name: string
  description: string
  cuisine: string
  image_url: string | null
  rating: number | string
  average_delivery_minutes: number
  distance_km: number | string
  is_open: boolean
  is_fictional: boolean
  min_price: number
  max_price: number
  is_pure_veg: boolean
  has_campus_deal: boolean
  has_offer: boolean
  matching_dishes: { id: string; name: string; price: number }[] | null
  total_count: number | string
}

export async function fetchRestaurantDiscovery(
  filters: RestaurantDiscoveryFilters,
  page: number,
): Promise<RestaurantDiscoveryPage> {
  if (!supabase) throw new Error('Restaurant discovery requires Supabase configuration.')
  const { data, error } = await supabase.rpc('discover_restaurants', {
    p_search: filters.search.slice(0, 100) || null,
    p_cuisine: filters.cuisine,
    p_min_rating: filters.minRating,
    p_max_delivery_minutes: filters.maxDeliveryMinutes,
    p_max_price: filters.maxPrice,
    p_vegetarian_only: filters.vegetarianOnly,
    p_offers_only: filters.offersOnly,
    p_campus_deals_only: filters.campusDealsOnly,
    p_sort_by: filters.sortBy,
    p_page: page,
    p_page_size: RESTAURANT_PAGE_SIZE,
  })
  if (error) throw new Error(`Could not load campus restaurants: ${error.message}`)

  const rows = (data ?? []) as unknown as RestaurantDiscoveryRow[]
  return {
    page,
    totalCount: Number(rows[0]?.total_count ?? 0),
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      cuisine: row.cuisine,
      image: row.image_url ?? '',
      rating: Number(row.rating),
      time: row.average_delivery_minutes,
      distance: Number(row.distance_km),
      isOpen: row.is_open,
      isFictional: row.is_fictional,
      minPrice: row.min_price,
      maxPrice: row.max_price,
      isPureVeg: row.is_pure_veg,
      hasCampusDeal: row.has_campus_deal,
      hasOffer: row.has_offer,
      matchingDishes: (row.matching_dishes ?? []).map((dish) => ({
        ...dish,
        restaurant: row.name,
        cuisine: row.cuisine,
      })),
    })),
  }
}

export async function fetchRestaurantCuisines(): Promise<string[]> {
  if (!supabase) return [...new Set(demoFoods.map((food) => food.cuisine))].sort()
  const { data, error } = await supabase.from('restaurants').select('cuisine').order('cuisine')
  if (error) throw new Error(`Could not load restaurant cuisines: ${error.message}`)
  return [...new Set((data ?? []).map((restaurant) => restaurant.cuisine))]
}

export async function fetchRemoteCart(): Promise<Food[]> {
  if (!supabase) return []
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError) throw new Error(`Could not verify account: ${authError.message}`)
  if (!user) return []
  const { data: cart, error: cartError } = await supabase.from('carts').select('id').eq('user_id', user.id).maybeSingle()
  if (cartError) throw new Error(`Could not load saved cart: ${cartError.message}`)
  if (!cart) return []
  const { data, error } = await supabase.from('cart_items')
    .select('quantity,customizations,menu_item:menu_items!inner(id,name,description,price,image_url,dietary_type,tags,is_available,category:menu_categories(name),customizations:item_customizations(id,name,additional_price,is_required),restaurant:restaurants!inner(id,name,description,cuisine,rating,average_delivery_minutes,image_url,is_open,is_fictional,distance_km))')
    .eq('cart_id', cart.id)
  if (error) throw new Error(`Could not load saved cart items: ${error.message}`)
  return ((data ?? []) as unknown as { quantity: number; customizations: string[]; menu_item: CatalogRow }[])
    .flatMap((line) => Array.from({ length: line.quantity }, () => {
      const food = mapCatalogRow(line.menu_item)
      const selectedIds = new Set(line.customizations ?? [])
      return { ...food, selectedCustomizations: (food.customizations ?? []).filter((item) => selectedIds.has(item.id)) }
    }))
}

export async function syncRemoteCart(items: Food[]): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.rpc('replace_cart_items', {
    p_items: groupCartItems(items),
  })
  if (error) throw new Error(`Could not save your cart: ${error.message}`)
}

export async function placeOrder(items: Food[], addressLine: string, couponCode?: string): Promise<string> {
  if (!supabase) throw new Error('Online ordering requires Supabase configuration.')
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) throw new Error('Sign in before placing an online order.')
  const address = addressLine.trim()
  if (address.length < 6) throw new Error('Enter a complete delivery address.')
  const { data: existingAddress, error: lookupError } = await supabase
    .from('addresses')
    .select('id')
    .eq('user_id', user.id)
    .eq('line', address)
    .maybeSingle()
  if (lookupError) throw new Error(`Could not check your saved address: ${lookupError.message}`)
  const { data: savedAddress, error: addressError } = existingAddress
    ? { data: existingAddress, error: null }
    : await supabase
      .from('addresses')
      .insert({ user_id: user.id, label: 'Delivery', line: address, is_default: false })
      .select('id')
      .single()
  if (addressError) throw new Error(`Could not save your delivery address: ${addressError.message}`)
  if (!existingAddress) {
    const { error: defaultError } = await supabase.rpc('set_default_address', { p_address_id: savedAddress.id })
    if (defaultError) throw new Error(`Address saved, but could not set it as your default: ${defaultError.message}`)
  }
  const { data, error } = await supabase.rpc('create_order', {
    p_address_id: savedAddress.id,
    p_items: groupCartItems(items),
    p_coupon_code: couponCode?.trim() || null,
  })
  if (error) throw new Error(`Could not place your order: ${error.message}`)
  return data
}

const MAX_RECOMMENDATIONS = 5

export type RecommendationOptions = {
  vegetarian: boolean
  spicy: boolean
  maxMinutes: number
  nonVegetarian?: boolean
  avoidSpicy?: boolean
  keywords?: string[]
  cheap?: boolean
  people?: number
  /** Ask the live Swiggy MCP menu first (read-only); falls back to the catalog with a notice. */
  live?: boolean
}

export type RecommendationResponse = {
  items: Food[]
  provider: string
  unmatchedKeywords: string[]
  keywordsApplied: boolean
  /** Set when the live Swiggy menu was requested: why it was used or why we fell back to the catalog. */
  liveNotice?: string
  source: 'catalog' | 'swiggy'
}

export async function recommendFoods(
  prompt: string,
  budget: number,
  foods: Food[],
  options: RecommendationOptions,
): Promise<RecommendationResponse> {
  const local = () => rankRecommendations(foods, {
    budget,
    vegetarian: options.vegetarian,
    nonVegetarian: options.nonVegetarian,
    spicy: options.spicy,
    avoidSpicy: options.avoidSpicy,
    maxMinutes: options.maxMinutes,
    keywords: options.keywords,
    cheap: options.cheap,
    people: options.people,
  })
  let liveNotice: string | undefined
  if (options.live) {
    const live = await searchSwiggy((options.keywords ?? []).join(' '))
    if (live.ok) {
      const { foods: liveFoods, unlabelled } = liveItemsToFoods(live.items, { vegetarian: options.vegetarian, nonVegetarian: options.nonVegetarian ?? false })
      // Swiggy already matched the dish words; we only apply budget, time, diet, spice and ordering.
      const ranked = rankRecommendations(liveFoods, {
        budget, vegetarian: false, nonVegetarian: false, spicy: options.spicy, avoidSpicy: options.avoidSpicy,
        maxMinutes: options.maxMinutes, keywords: [], cheap: options.cheap, people: options.people,
      })
      const notes = [unlabelled ? `${unlabelled} Swiggy dish${unlabelled > 1 ? 'es' : ''} had no veg/non-veg label, so they were left out.` : '']
      return {
        items: ranked.items.slice(0, MAX_RECOMMENDATIONS).map((food) => ({ ...food, reason: `₹${food.price} fits your budget · live from Swiggy` })),
        provider: 'Swiggy MCP (live)', unmatchedKeywords: [], keywordsApplied: (options.keywords ?? []).length > 0,
        liveNotice: notes.filter(Boolean).join(' ') || undefined, source: 'swiggy',
      }
    }
    liveNotice = `Swiggy live was not used: ${live.detail} Showing the campus catalog instead.`
  }
  if (isSupabaseConfigured && supabase) {
    const dietary = options.vegetarian ? ['vegetarian'] : options.nonVegetarian ? ['non_vegetarian'] : []
    const query = (options.keywords ?? []).join(' ') || prompt.slice(0, 500)
    const { data, error } = await supabase.functions.invoke<{ item_ids: string[]; provider: string }>('recommendations', {
      body: {
        prompt: query,
        budget,
        dietary,
        spicy: options.spicy,
        avoidSpicy: options.avoidSpicy ?? false,
        cheap: options.cheap ?? false,
        people: options.people ?? 1,
        maxMinutes: options.maxMinutes,
      },
    })
    if (!error && data) {
      const byId = new Map(foods.map((food) => [food.id, food]))
      const reference = local()
      return {
        items: data.item_ids.map((id) => byId.get(id)).filter((food): food is Food => Boolean(food)),
        provider: data.provider,
        unmatchedKeywords: reference.unmatchedKeywords,
        keywordsApplied: reference.keywordsApplied,
        liveNotice,
        source: 'catalog' as const,
      }
    }
  }
  const ranked = local()
  return { ...ranked, liveNotice, source: 'catalog', items: ranked.items.slice(0, MAX_RECOMMENDATIONS), provider: isSupabaseConfigured ? 'catalog fallback' : 'local deterministic demo' }
}
