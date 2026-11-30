import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useApiQuery } from "../api/useApi";
import { STATUS_FLOW } from "../api/types";
import type { Kpis, Order, OrderStatus } from "../api/types";
import { OrderStatusBadge } from "../components/OrderStatusBadge";
import { QueryState } from "../components/QueryState";

const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const orderTotal = (o: Order) => o.items.reduce((s, i) => s + i.qty * i.price, 0);

const BAR_COLORS: Record<string, string> = {
  CREADO: "bg-slate-400",
  ACEPTADO: "bg-blue-500",
  EN_PREPARACION: "bg-amber-500",
  DESPACHADO: "bg-indigo-500",
  ENTREGADO: "bg-emerald-500",
  CANCELADO: "bg-red-500",
};

export function Dashboard() {
  const { account } = useAuth();
  const roles = account?.roles ?? [];
  const isAdmin = roles.includes("Admin");
  const isStaff = isAdmin || roles.includes("Operador");

  const { data: orders, error, loading } = useApiQuery<Order[]>("/api/orders");
  // Solo Admin tiene permiso en /api/report/kpis; el resto no lo necesita.
  const { data: kpis } = useApiQuery<Kpis>(isAdmin ? "/api/report/kpis" : null);

  const stats = useMemo(() => {
    const all = orders ?? [];
    const delivered = all.filter((o) => o.status === "ENTREGADO");
    const cancelled = all.filter((o) => o.status === "CANCELADO");
    const active = all.filter((o) => o.status !== "ENTREGADO" && o.status !== "CANCELADO");
    const sales = delivered.reduce((s, o) => s + orderTotal(o), 0);

    const byStatus: Record<string, number> = {};
    for (const o of all) byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;

    const products = new Map<string, number>();
    for (const o of delivered) for (const i of o.items) products.set(i.productName, (products.get(i.productName) ?? 0) + i.qty);
    const top = [...products.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

    const recent = [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);

    return {
      total: all.length,
      active: active.length,
      cancelled: cancelled.length,
      sales,
      ticket: delivered.length ? sales / delivered.length : 0,
      cancelRate: all.length ? (cancelled.length / all.length) * 100 : 0,
      byStatus,
      top,
      recent,
    };
  }, [orders]);

  const salesByHour = isAdmin ? kpis?.salesByHour : undefined;
  const leadTime = isAdmin ? kpis?.leadTimeAvgMinutes : undefined;
  const statusOrder: OrderStatus[] = [...STATUS_FLOW, "CANCELADO"];
  const maxStatus = Math.max(1, ...Object.values(stats.byStatus));
  const maxTop = Math.max(1, ...stats.top.map(([, q]) => q));
  const maxHour = Math.max(1, ...(salesByHour?.map((s) => s.total) ?? []));

  return (
    <div>
      <div className="mb-5 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Hola, {account?.name ?? "bienvenido"}. {isStaff ? "Resumen operativo de Pedidos360." : "Resumen de tus pedidos."}
          </p>
        </div>
        <Link to="/orders" className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700">
          Ver pedidos
        </Link>
      </div>

      <QueryState loading={loading} error={error} />

      {orders && (
        <div className="space-y-4">
          {/* KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label={isStaff ? "Ventas (entregados)" : "Total gastado"} value={clp(stats.sales)} hint="Pedidos ENTREGADO" accent="text-emerald-600" />
            <Kpi label="Pedidos totales" value={String(stats.total)} hint={`${stats.active} en curso`} />
            <Kpi label="Ticket promedio" value={clp(stats.ticket)} hint="Por pedido entregado" />
            <Kpi
              label={leadTime !== undefined ? "Lead time promedio" : "Cancelados"}
              value={leadTime !== undefined ? `${leadTime.toFixed(1)} min` : String(stats.cancelled)}
              hint={leadTime !== undefined ? `${stats.cancelRate.toFixed(0)}% cancelados` : `${stats.cancelRate.toFixed(0)}% del total`}
              accent={leadTime === undefined ? "text-red-600" : undefined}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Pedidos por estado */}
            <Panel title="Pedidos por estado" className="lg:col-span-2">
              <div className="space-y-2.5">
                {statusOrder.map((s) => {
                  const n = stats.byStatus[s] ?? 0;
                  return (
                    <div key={s} className="flex items-center gap-3 text-xs text-slate-600">
                      <span className="w-28 shrink-0">{s.replace("_", " ")}</span>
                      <div className="h-3 flex-1 rounded-full bg-slate-100">
                        <div className={`h-3 rounded-full ${BAR_COLORS[s]}`} style={{ width: `${(n / maxStatus) * 100}%` }} />
                      </div>
                      <span className="w-6 text-right font-medium text-slate-900">{n}</span>
                    </div>
                  );
                })}
              </div>
            </Panel>

            {/* Top productos */}
            <Panel title="Productos más vendidos">
              {stats.top.length === 0 && <p className="text-sm text-slate-400">Aún sin ventas.</p>}
              <ol className="space-y-3">
                {stats.top.map(([name, qty], i) => (
                  <li key={name} className="text-sm">
                    <div className="flex justify-between text-slate-700">
                      <span><span className="mr-2 text-slate-400">{i + 1}.</span>{name}</span>
                      <span className="font-medium text-slate-900">{qty} u.</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                      <div className="h-1.5 rounded-full bg-slate-900" style={{ width: `${(qty / maxTop) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Últimos pedidos */}
            <Panel title="Últimos pedidos" className={salesByHour ? "" : "lg:col-span-3"}>
              <ul className="divide-y divide-slate-100">
                {stats.recent.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{o.customerName}</p>
                      <p className="truncate text-xs text-slate-500">
                        {o.items.map((i) => `${i.qty}x ${i.productName}`).join(", ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-medium text-slate-900">{clp(orderTotal(o))}</span>
                      <OrderStatusBadge status={o.status} />
                    </div>
                  </li>
                ))}
                {stats.recent.length === 0 && <li className="py-2 text-sm text-slate-400">Sin pedidos todavía.</li>}
              </ul>
            </Panel>

            {/* Ventas por hora (solo Admin, viene de Kafka -> ms report) */}
            {salesByHour && (
              <Panel title="Ventas por hora" className="lg:col-span-2">
                {salesByHour.length === 0 && <p className="text-sm text-slate-400">Sin ventas.</p>}
                <div className="flex h-40 items-end gap-2">
                  {salesByHour.map((s) => (
                    <div key={s.hour} className="flex flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-[10px] text-slate-500">{clp(s.total)}</span>
                      <div className="w-full rounded-t bg-slate-900" style={{ height: `${Math.max(4, (s.total / maxHour) * 100)}px` }} />
                      <span className="text-[10px] text-slate-400">
                        {new Date(s.hour).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, hint, accent }: { label: string; value: string; hint: string; accent?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${accent ?? "text-slate-900"}`}>{value}</p>
      <p className="mt-0.5 text-xs text-slate-400">{hint}</p>
    </div>
  );
}

function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      <h2 className="mb-3 text-sm font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}