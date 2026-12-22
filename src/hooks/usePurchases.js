import { savePurchase } from '../services/firebase/purchase';
import { useState, useEffect, useCallback } from 'react';
import { COLLECTIONS } from '../constants/collections';
import {
  subscribeCollection,
  getCachedCollection,
  saveStoredCollection,
  addDocument,
  getDocument,
  updateDocument,
} from '../services/firebase/firestore';
import { calculateTotalStock } from '../utils/calculations';
import { toast } from 'sonner';

export function usePurchases() {
  const [purchases, setPurchases] = useState(() => {
    const cached = getCachedCollection(COLLECTIONS.PURCHASES);
    if (!cached) return [];
    return [...cached].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  });
  const [loading, setLoading] = useState(() => !getCachedCollection(COLLECTIONS.PURCHASES));

  useEffect(() => {
    const unsubscribe = subscribeCollection(
      COLLECTIONS.PURCHASES,
      [],
      (data) => {
        const sorted = (data || []).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
        setPurchases(sorted);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsubscribe();
  }, []);

  /**
   * Register purchase and automatically increment stock in product variants
   */
  const createPurchase = useCallback(async (purchaseData) => {
    try {
      const res = await savePurchase(purchaseData);
      toast.success('Compra ' + res.purchaseNumber + ' registrada y stock actualizado');
      return res;
    } catch (error) {
      console.error('Error creating purchase:', error);
      toast.error('Error al registrar compra');
      throw error;
    }
  }, []);

  return { purchases, loading, createPurchase };
}


