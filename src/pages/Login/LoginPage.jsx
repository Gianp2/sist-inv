import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Boxes, Lock, Mail, Shirt, ShieldCheck, ChartNoAxesCombined, ShoppingBag } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../context/SettingsContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { toastAlert } from '../../components/ui/Toast';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const { login, user, resetPassword } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const storeName = settings?.businessName || 'Sistema Inv';
  const from = location.state?.from?.pathname && location.state.from.pathname !== '/login' ? location.state.from.pathname : '/';
  useEffect(() => { if (user) navigate(from, { replace: true }); }, [user, navigate, from]);
  async function handleSubmit(event) {
    event.preventDefault();
    if (loading || recovering) return;
    setLoading(true);
    try {
      const logged = await login(email.trim(), password);
      sessionStorage.setItem('sistema_startup_toast', 'true');
      toastAlert.welcome(logged.displayName || 'Usuario', storeName, logged.role === 'ADMIN' ? 'Administración' : 'Equipo');
      navigate(from, { replace: true });
    } catch (error) {
      toastAlert.error('No pudimos iniciar sesión', error?.message || 'Revisá tus datos e intentá nuevamente.');
    } finally { setLoading(false); }
  }
  async function recover() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { toastAlert.warning('Ingresá tu correo', 'Escribí el correo asociado a tu cuenta.'); return; }
    setRecovering(true);
    try { await resetPassword(email.trim()); } catch (_) {} finally { setRecovering(false); }
  }
  return (
    <main className="login-screen min-h-[100dvh] grid lg:grid-cols-[1fr_1fr] bg-white">
      <section className="hidden lg:flex relative overflow-hidden bg-[#10223e] text-white flex-col justify-between p-12 xl:p-16">
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,#285ca5_0%,transparent_60%)]" />
        <div className="relative flex items-center gap-3"><div className="p-3 bg-white/10 rounded-xl ring-1 ring-white/15"><Shirt size={26}/></div><span className="font-semibold text-xl">{storeName}</span></div>
        <div className="relative max-w-lg space-y-7">
          <h1 className="text-5xl xl:text-6xl font-medium leading-[1.12] text-white">Tu negocio,<br/>en un solo lugar.</h1>
          <div className="grid gap-3">
            {[[Boxes,'Inventario y variantes'],[ShoppingBag,'Ventas y caja'],[ChartNoAxesCombined,'Reportes y gestión']].map(([Icon,label]) => <div key={label} className="flex items-center gap-3 text-blue-100"><Icon size={18}/>{label}</div>)}
          </div>
        </div>
        <p className="relative text-sm text-blue-200">Gestión comercial para indumentaria</p>
      </section>
      <section className="login-form flex flex-col items-center justify-center px-6 py-10 sm:p-12">
        <div className="w-full max-w-[400px]">
          <div className="flex items-center gap-3 mb-10 lg:hidden"><div className="p-3 bg-blue-700 text-white rounded-xl"><Shirt size={24}/></div><div><p className="font-bold">{storeName}</p><p className="text-xs text-neutral-500">Gestión comercial</p></div></div>
          <h2 className="text-3xl font-semibold tracking-tight">Iniciar sesión</h2>
          <p className="text-sm text-neutral-500 mt-2 mb-8">Ingresá con tu cuenta para continuar.</p>
          <form onSubmit={handleSubmit} className="space-y-5">
            <Input label="Correo electrónico" type="email" placeholder="nombre@correo.com" value={email} onChange={e=>setEmail(e.target.value)} leftIcon={Mail} required disabled={loading || recovering} autoComplete="username" className="h-12" />
            <Input label="Contraseña" type="password" placeholder="Tu contraseña" value={password} onChange={e=>setPassword(e.target.value)} leftIcon={Lock} showPasswordToggle required disabled={loading || recovering} autoComplete="current-password" className="h-12" />
            <div className="flex justify-end"><button type="button" disabled={loading || recovering} onClick={recover} className="text-sm font-medium text-blue-700 hover:underline">{recovering ? 'Enviando...' : '¿Olvidaste tu contraseña?'}</button></div>
            <Button type="submit" isLoading={loading} disabled={recovering} rightIcon={ArrowRight} className="w-full h-12">Ingresar</Button>
          </form>
          <div className="flex items-center justify-center gap-2 mt-8 text-xs text-neutral-500"><ShieldCheck size={16} className="text-emerald-600"/> Acceso con tu cuenta personal</div>
          <p className="text-center text-xs text-neutral-400 mt-10">Desarrollado por G. Pasquinelli</p>
        </div>
      </section>
    </main>
  );
}
