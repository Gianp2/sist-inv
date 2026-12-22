// Pure stock validation, shared by the transactional checkout and tests.
export function deductSaleStock(product, items) {
  const variants = (product.variants || []).map(v => ({ ...v }));
  let stock = Number(product.stock) || 0;
  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isSafeInteger(qty) || qty <= 0) throw new Error('La cantidad debe ser un número entero positivo.');
    if (variants.length) {
      const index = variants.findIndex(v => item.variantId ? v.id === item.variantId : v.color === item.color && v.size === item.size);
      if (index < 0) throw new Error('La variante de ' + product.name + ' ya no existe.');
      const available = Number(variants[index].stock) || 0;
      if (available < qty) throw new Error('Stock insuficiente de ' + product.name + '. Disponible: ' + available);
      variants[index].stock = available - qty;
    } else {
      if (stock < qty) throw new Error('Stock insuficiente de ' + product.name + '. Disponible: ' + stock);
      stock -= qty;
    }
  }
  return { variants, stock: variants.length ? variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) : stock };
}
