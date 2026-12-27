import { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Boxes,
  ShoppingCart,
  Receipt,
  Truck,
  Users,
  FileBarChart,
  BrainCircuit,
  Bot,
  Building2,
  Wallet,
  Settings,
  LogOut,
  Moon,
  Sun,
  Wifi,
  WifiOff,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/inventory', label: 'Inventory', icon: Boxes },
  { to: '/billing', label: 'Billing / POS', icon: ShoppingCart },
  { to: '/sales', label: 'Sales', icon: Receipt },
  { to: '/purchases', label: 'Purchases', icon: Truck },
  { to: '/suppliers', label: 'Suppliers', icon: Users },
  { to: '/expenses', label: 'Expenses', icon: Wallet },
  { to: '/reports', label: 'Reports', icon: FileBarChart },
  { to: '/ai-insights', label: 'Business Insights', icon: BrainCircuit },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Bot },
  { to: '/businesses', label: 'Businesses', icon: Building2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function MainLayout() {
  const { user, business, businesses, switchBusiness, logout } = useAuth();
  const [dark, setDark] = useState(() => localStorage.getItem('assetx_theme') === 'dark');
  const [online, setOnline] = useState(navigator.onLine);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('assetx_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b space-y-2">
        <div className="flex items-center gap-3 px-1">
          <div className="h-9 w-9 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-bold shrink-0">
            AX
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-sm truncate">{business?.name || 'AssetX'}</p>
            <p className="text-[11px] text-muted-foreground truncate">{business?.business_type || 'Edge AI Inventory'}</p>
          </div>
        </div>
        {businesses.length > 0 && (
          <select
            value={business?.id || ''}
            onChange={(e) => switchBusiness(Number(e.target.value))}
            className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium"
            title="Switch Active Business"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.business_type})
              </option>
            ))}
          </select>
        )}
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              }`
            }
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t space-y-2">
        <div className="px-3 py-1.5 text-xs text-muted-foreground flex items-center justify-between">
          <span className="truncate font-medium text-foreground">{user?.full_name}</span>
          <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-muted">{user?.role}</span>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-destructive hover:bg-destructive/10 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col border-r bg-card shrink-0">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 bg-card border-r z-10 flex flex-col">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 p-1 rounded-md hover:bg-accent"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b bg-card px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-md hover:bg-accent"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs px-2.5 py-1 rounded-full bg-muted text-muted-foreground flex items-center gap-1.5">
              {online ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                  Local Server Connected
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-500" />
                  Offline Mode (Local)
                </>
              )}
            </span>
          </div>

          <button
            onClick={() => setDark((d) => !d)}
            className="p-2 rounded-md border hover:bg-accent transition-colors"
            title="Toggle theme"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="flex-1 p-4 md:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
