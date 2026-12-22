import test from 'node:test';
import assert from 'node:assert/strict';
import { deductSaleStock } from '../src/utils/saleStock.js';
const product = { name: 'Remera', stock: 8, variants: [{id:'a',size:'M',color:'Azul',stock:3},{id:'b',size:'M',color:'Azul',stock:5}] };
test('updates only the selected variant and its total', () => {
  const updated = deductSaleStock(product,[{variantId:'a',quantity:2}]);
  assert.equal(updated.stock,6);
  assert.equal(updated.variants[1].stock,5);
  assert.equal(product.variants[0].stock,3);
});
test('rejects overselling with multiple cart lines', () => assert.throws(()=>deductSaleStock(product,[{variantId:'a',quantity:2},{variantId:'a',quantity:2}]),/Stock insuficiente/));
test('rejects missing variants', () => assert.throws(()=>deductSaleStock(product,[{variantId:'missing',quantity:1}]),/variante/));
test('rejects fractional or non-positive quantities', () => {
  for (const quantity of [0,-1,0.5,Infinity]) assert.throws(()=>deductSaleStock(product,[{variantId:'a',quantity}]),/entero/);
});
test('supports products without variants', () => assert.equal(deductSaleStock({name:'P',stock:3},[{quantity:2}]).stock,1));
test('rejects overselling products without variants', () => assert.throws(()=>deductSaleStock({name:'P',stock:3},[{quantity:4}]),/Stock insuficiente/));
