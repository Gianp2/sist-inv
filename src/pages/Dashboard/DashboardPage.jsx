import { useProducts } from '../../hooks/useProducts';
import { useCashRegister } from '../../context/CashContext';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { StatCards } from './StatCards';
import { SalesCharts } from './SalesCharts';
import { RecentActivity } from './RecentActivity';
import { QuickActions } from './QuickActions';
import { Skeleton, CardSkeleton } from '../../components/ui/Skeleton';
import { Info, CalendarDays, CircleDollarSign } from 'lucide-react';
import { businessDate } from '../../utils/formatters';
import { Link } from 'react-router-dom';

export function DashboardPage() {
  const { products, loading: productsLoading } = useProducts();
  const { allMovements, movements, isCashOpen, loading: cashLoading } = useCashRegister();
  const { settings } = useSettings();
  const { can, roleLabel, user } = useAuth();
  const rawStoreName = settings?.businessName || 'Sistema Inv';
  const storeName = /dual/i.test(rawStoreName) ? 'Sistema Inv' : rawStoreName;
  const canSeeFinancials = can('dashboard.financials');

  if (productsLoading || cashLoading) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-10 w-64" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  // Current Date Strings
  const todayStr = businessDate();
  const currentMonthStr = todayStr.substring(0, 7);

  // Cash Calculations
  const todayMovements = allMovements.filter((m) => businessDate(m.date) === todayStr);
  const todayIncome = todayMovements
    .filter((m) => (m.type === 'INGRESO' || m.type === 'VENTA') && m.paymentMethod !== 'CUENTA_CORRIENTE')
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);

  const monthMovements = allMovements.filter((m) => businessDate(m.date).startsWith(currentMonthStr));
  const monthIncome = monthMovements
    .filter((m) => (m.type === 'INGRESO' || m.type === 'VENTA') && m.paymentMethod !== 'CUENTA_CORRIENTE')
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);
  const monthExpense = monthMovements
    .filter((m) => m.type === 'EGRESO' || m.type === 'RETIRO' || m.type === 'GASTO' || m.type === 'COMPRA')
    .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);

  // Stock Calculations
  const totalStockUnits = products.filter(p => p.active !== false).reduce((acc, p) => acc + (Number(p.stock) || 0), 0);
  const lowStockProducts = products.filter((p) => p.active !== false && (Number(p.stock) || 0) <= (Number(p.stockMin ?? 5)) && (Number(p.stock) || 0) > 0);
  const outOfStockProducts = products.filter((p) => p.active !== false && (Number(p.stock) || 0) === 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-semibold text-neutral-900 tracking-tight">Hola, {user?.displayName?.split(" ")[0] || "bienvenido"}</h1><span className="flex gap-2 items-center text-xs text-neutral-500"><CalendarDays size={15}/>{new Date().toLocaleDateString("es-AR", {weekday:"long", day:"numeric", month:"long"})}</span></div>
          <p className="text-xs text-neutral-500 mt-0.5">
            Resumen de tu negocio
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-3"><CircleDollarSign className={isCashOpen ? "text-emerald-600" : "text-neutral-500"} size={20}/><span className="font-medium text-sm">{isCashOpen ? "Caja abierta" : "Caja cerrada"}</span>{can("cash.view") && <Link to="/caja" className="ml-auto text-sm font-semibold text-blue-700">{isCashOpen ? "Ver turno" : "Abrir caja"}</Link>}</div>
        <QuickActions />
      </div>

      {/* Role Notice for Employees */}
      {!canSeeFinancials && (
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3 p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/80 text-blue-900 text-xs text-center sm:text-left">
          <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold">Sesión activa como {roleLabel}:</span>{' '}
            <span className="text-blue-800">
              Accedé a las operaciones habilitadas para tu perfil.
            </span>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <StatCards
        todayIncome={todayIncome}
        monthIncome={monthIncome}
        monthExpense={monthExpense}
        totalStockUnits={totalStockUnits}
        lowStockCount={lowStockProducts.length}
        outOfStockCount={outOfStockProducts.length}
        todaySalesCount={todayMovements.filter((m) => m.type === 'VENTA').length}
        productsCount={products.length}
      />

      {/* Cash Flow Charts (Solo Dueña / Admin) */}
      {canSeeFinancials && <SalesCharts movements={allMovements} />}

      {/* Recent Activity & Stock alerts */}
      <RecentActivity movements={canSeeFinancials ? allMovements : movements} lowStockProducts={[...outOfStockProducts, ...lowStockProducts]} />
    </div>
  );
}

