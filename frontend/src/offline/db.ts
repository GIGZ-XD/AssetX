import Dexie, { type Table } from 'dexie';
import type { Product } from '@/types';

class AssetXOfflineDB extends Dexie {
  products!: Table<Product, number>;

  constructor() {
    super('AssetXLocalCache');
    this.version(1).stores({
      products: 'id, sku, name, category_id',
    });
  }
}

export const offlineDb = new AssetXOfflineDB();
