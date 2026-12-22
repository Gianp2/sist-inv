import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from './config';
import { COLLECTIONS as C } from '../../constants/collections';
import { sanitizeForFirestore } from './firestore';
import { deductSaleStock } from '../../utils/saleStock';

export async function saveCheckout({ items, total, paymentMethod, customerId, customerName, notes, date, shiftId, seller }) {
  if (!items?.length || items.some(item => !item.productId || !Number.isFinite(Number(item.price)) || Number(item.price) < 0)) throw new Error('Revisá las prendas y sus precios.');
  const amount = Math.round(Number(total) * 100) / 100;
  const itemTotal = Math.round(items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.price), 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount !== itemTotal) throw new Error('El importe de la venta no es válido.');
  const isCredit = paymentMethod === 'CUENTA_CORRIENTE';
  if (isCredit && !customerId) throw new Error('Seleccioná un cliente para la cuenta corriente.');
  const saleRef = doc(collection(db, C.SALES));
  const saleNumber = 'VTA-' + saleRef.id.slice(0, 8).toUpperCase();
  const movementRef = doc(collection(db, C.CASH_MOVEMENTS));
  const customerRef = customerId ? doc(db, C.CUSTOMERS, customerId) : null;
  const shiftRef = shiftId ? doc(db, C.CASH_REGISTERS, shiftId) : null;
  const productIds = [...new Set(items.map(i => i.productId))];
  const productRefs = productIds.map(id => doc(db, C.PRODUCTS, id));
  const timestamp = date || new Date().toISOString();
  const itemsSummary = items.map(i => i.productName + ' (' + i.size + '/' + i.color + ') x' + i.quantity).join(', ');
  await runTransaction(db, async tx => {
    // Firestore requires all reads before writes; retries re-check live stock.
    const snapshots = await Promise.all(productRefs.map(ref => tx.get(ref)));
    const customer = customerRef ? await tx.get(customerRef) : null;
    const shift = shiftRef ? await tx.get(shiftRef) : null;
    if (customer && !customer.exists()) throw new Error('El cliente seleccionado ya no existe.');
    if (shift && (!shift.exists() || !['ABIERTA','OPEN','open'].includes(shift.data().status))) throw new Error('La caja se cerró. Actualizá la pantalla y volvé a intentar.');
    const changes = snapshots.map((snap, index) => {
      if (!snap.exists()) throw new Error('Una prenda ya no existe.');
      if (snap.data().active === false) throw new Error('Una prenda está inactiva.');
      return deductSaleStock(snap.data(), items.filter(item => item.productId === productIds[index]));
    });
    const write = (ref, data) => tx.set(ref, { ...sanitizeForFirestore(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    changes.forEach((change, i) => tx.update(productRefs[i], { ...change, lastSaleDate: timestamp, updatedAt: serverTimestamp() }));
    items.forEach(item => write(doc(collection(db, C.STOCK_MOVEMENTS)), {
      productId: item.productId, productName: item.productName, variantId: item.variantId || null, size: item.size || 'Único', color: item.color || 'Único', quantity: -Number(item.quantity), type: 'VENTA', referenceId: saleNumber, date: timestamp,
    }));
    write(saleRef, { saleNumber, items, total: amount, paymentMethod, isCredit, cashRegisterId: shiftId || null, customerId: customerId || null, customerName: customerName || 'Consumidor Final', seller, notes: notes || '', date: timestamp, status: 'COMPLETADA' });
    if (customer) {
      const data = customer.data();
      const debt = Number(data.currentBalance) || 0;
      tx.update(customerRef, { totalPurchases: (Number(data.totalPurchases) || 0) + amount, purchaseCount: (Number(data.purchaseCount) || 0) + 1, currentBalance: debt + (isCredit ? amount : 0), lastPurchaseDate: timestamp, updatedAt: serverTimestamp() });
      if (isCredit) write(doc(collection(db, C.CURRENT_ACCOUNTS)), { customerId, customerName: customerName || data.name, customerPhone: data.phone || '', type: 'DEUDA', amount, saleNumber, itemsSummary, notes: notes || 'Venta a cuenta corriente', user: seller, date: timestamp, previousBalance: debt, balanceAfter: debt + amount });
    }
    write(movementRef, { cashRegisterId: shiftId || 'sin_turno', type: 'VENTA', category: isCredit ? 'Venta Cuenta Corriente' : 'Venta Mostrador', amount, description: 'Venta ' + saleNumber + ': ' + itemsSummary + (notes ? ' - ' + notes : ''), paymentMethod, user: seller, date: timestamp, saleId: saleRef.id });
    if (shift) tx.update(shiftRef, { totalIncome: (Number(shift.data().totalIncome) || 0) + amount, updatedAt: serverTimestamp() });
  });
  return saleNumber;
}
