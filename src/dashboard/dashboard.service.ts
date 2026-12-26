import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import {
  conversions,
  customers,
  items,
  locations,
  productions,
  purchases,
  sales,
  stock,
  stockMovements,
  suppliers,
  transfers,
} from '../database/schema';

@Injectable()
export class DashboardService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  private count(table: any, active?: any) {
    return this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(table)
      .where(active);
  }

  /** Active (non-cancelled) documents in the last 30 days. */
  private recentDocs(table: any) {
    return this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(table)
      .where(
        and(
          eq(table.status, 'ACTIVE'),
          sql`${table.date} >= current_date - interval '30 days'`,
        ),
      );
  }

  async summary() {
    const [
      [itemCount],
      [locationCount],
      [supplierCount],
      [customerCount],
      stockByLocation,
      [purchaseCount],
      [saleCount],
      [transferCount],
      [conversionCount],
      [productionCount],
      recentMovements,
      lowStocks,
    ] = await Promise.all([
      this.count(items, eq(items.isActive, true)),
      this.count(locations, eq(locations.isActive, true)),
      this.count(suppliers, eq(suppliers.isActive, true)),
      this.count(customers, eq(customers.isActive, true)),
      this.db
        .select({
          locationId: locations.id,
          code: locations.code,
          name: locations.name,
          itemsInStock: sql<number>`count(${stock.id}) filter (where ${stock.qty} > 0)::int`,
        })
        .from(locations)
        .leftJoin(stock, eq(stock.locationId, locations.id))
        .where(eq(locations.isActive, true))
        .groupBy(locations.id, locations.code, locations.name)
        .orderBy(locations.code),
      this.recentDocs(purchases),
      this.recentDocs(sales),
      this.recentDocs(transfers),
      this.recentDocs(conversions),
      this.recentDocs(productions),
      this.db
        .select({
          id: stockMovements.id,
          itemCode: items.itemCode,
          itemName: items.itemName,
          locationCode: locations.code,
          qtyChange: stockMovements.qtyChange,
          balanceAfter: stockMovements.balanceAfter,
          type: stockMovements.type,
          date: stockMovements.date,
          createdAt: stockMovements.createdAt,
        })
        .from(stockMovements)
        .innerJoin(items, eq(items.id, stockMovements.itemId))
        .innerJoin(locations, eq(locations.id, stockMovements.locationId))
        .orderBy(desc(stockMovements.createdAt))
        .limit(10),
      this.db
        .select({
          itemId: items.id,
          itemCode: items.itemCode,
          itemName: items.itemName,
          uom: items.uom,
          isLoose: items.isLoose,
          totalQty: sql<string>`coalesce(sum(${stock.qty}), 0)::text`,
          threshold: sql<string>`coalesce(${items.lowStockAlertLevel}, case when ${items.isLoose} then 100 else 5 end)::text`,
        })
        .from(items)
        .leftJoin(stock, eq(stock.itemId, items.id))
        .where(eq(items.isActive, true))
        .groupBy(
          items.id,
          items.itemCode,
          items.itemName,
          items.uom,
          items.isLoose,
          items.lowStockAlertLevel,
        )
        .having(
          sql`coalesce(sum(${stock.qty}), 0) <= coalesce(${items.lowStockAlertLevel}, case when ${items.isLoose} then 100 else 5 end)`,
        )
        .orderBy(sql`coalesce(sum(${stock.qty}), 0) asc`),
    ]);

    return {
      totals: {
        activeItems: itemCount.count,
        activeLocations: locationCount.count,
        activeSuppliers: supplierCount.count,
        activeCustomers: customerCount.count,
      },
      stockByLocation,
      documentsLast30Days: {
        purchases: purchaseCount.count,
        sales: saleCount.count,
        transfers: transferCount.count,
        conversions: conversionCount.count,
        productions: productionCount.count,
      },
      recentMovements,
      lowStocks,
    };
  }
}
