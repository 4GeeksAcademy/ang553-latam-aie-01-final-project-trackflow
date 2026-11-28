import type { SupplierCategory, SupplierStatus } from "@/types/suppliers";

export const supplierCategoryLabel: Record<SupplierCategory, string> = {
  carrier_last_mile: "Last-mile carriers",
  carrier_international: "International carriers",
  warehouse_supplies: "Warehouse supplies",
  packaging_materials: "Packaging materials",
  reverse_logistics: "Reverse logistics",
  fleet_maintenance: "Fleet maintenance",
  it_and_wms_software: "IT and warehouse software",
  cleaning_and_facilities: "Cleaning and facilities",
};

export const supplierStatusLabel: Record<SupplierStatus, string> = {
  active: "Active",
  suspended: "Suspended",
};
