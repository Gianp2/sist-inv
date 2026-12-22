import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from './config';
import { COLLECTIONS as C } from '../../constants/collections';
import { sanitizeForFirestore } from './firestore';

export async function savePurchase(data) {
  const items = data.items || [];
  if (!items.length || items.some(i => !i.productId || !Number.isSafeInteger(Number(i.quantity)) || Number(i.quantity) <= 0 || !Number.isFinite(Number(i.costPrice)) || Number(i.costPrice) < 0)) throw new Error('Revisá las cantidades y los costos.');
  const ref = doc(collection(db, C.PURCHASES));
  const purchaseNumber = 'COM-' + ref.id.slice(0,8).toUpperCase();
  const date = new Date().toISOString();
  const ids = [...new Set(items.map(i => i.productId))];
  const refs = ids.map(id => doc(db, C.PRODUCTS, id));
  const total = Math.round(items.reduce((sum,i) => sum + Number(i.quantity)*Number(i.costPrice), 0)*100)/100;
  await runTransaction(db, async tx => {
    const snapshots = await Promise.all(refs.map(r => tx.get(r)));
    const write = (r, value) => tx.set(r,{ ...sanitizeForFirestore(value), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    snapshots.forEach((snap,index) => {
      if (!snap.exists()) throw new Error('Una prenda de la compra ya no existe.');
      const product = snap.data();
      const variants = (product.variants || []).map(v => ({...v}));
      let stock = Number(product.stock) || 0;
      let cost = Number(product.costPrice) || 0;
      const history = [...(Array.isArray(product.costHistory) ? product.costHistory : [])];
      for (const item of items.filter(i => i.productId === ids[index])) {
        const qty = Number(item.quantity);
        if (variants.length) {
          const v = variants.find(v => item.variantId ? v.id === item.variantId : v.color === item.color && v.size === item.size);
          if (!v) throw new Error('Seleccioná una variante válida para ' + product.name);
          v.stock = (Number(v.stock) || 0) + qty;
        }
        stock += qty;
        cost = Number(item.costPrice) || cost;
        if (Number(item.costPrice) > 0) history.unshift({ productId: item.productId, productName: item.productName || product.name, cost, quantity: qty, supplierId: data.supplierId || null, supplierName: data.supplierName || null, purchaseId: ref.id, purchaseNumber, date, time: new Date().toLocaleTimeString('es-AR'), reason: 'Ingreso por compra ' + purchaseNumber });
        write(doc(collection(db,C.STOCK_MOVEMENTS)), { productId:item.productId, productName:item.productName || product.name, variantId:item.variantId || null, size:item.size || 'Único', color:item.color || 'Único', quantity:qty, type:'COMPRA', referenceId:ref.id,date });
      }
      tx.update(refs[index],{ variants, stock:variants.length ? variants.reduce((sum,v)=>sum+(Number(v.stock)||0),0) : stock, costPrice:cost,cost, costHistory:history, entryDate:product.entryDate || date,lastStockEntryDate:date,updatedAt:serverTimestamp() });
    });
    write(ref, {...data,total,purchaseNumber,date});
    if (data.registerCashExpense && total > 0) write(doc(collection(db,C.CASH_MOVEMENTS)), { type:'EGRESO',category:'Compra de Mercadería / Proveedor',amount:total,description:'Compra '+purchaseNumber+' - '+(data.supplierName || 'Proveedor'),paymentMethod:data.paymentMethod || 'EFECTIVO',date,referenceId:ref.id,user:data.user || 'Administrador' });
  });
  return { id:ref.id, purchaseNumber, total };
}
