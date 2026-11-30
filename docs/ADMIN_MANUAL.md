# Administrator User Manual — SHAPE U

Access the dedicated administrator portal directly at `/admin`. For security, no administrator login link appears in the customer storefront navigation.

## Roles & Permissions (Backend Enforced)

| Role | Access Scope |
|---|---|
| **Super Admin** | Full access across products, orders, inventory, marketing, AI review, website settings, audit logs, and staff creation |
| **Product Manager** | Products, variants, categories, collections, media uploads, inventory, and AI colour reviews |
| **Order Manager** | Orders, shipping tracking, refunds, invoices, and read-only inventory/analytics |
| **Content Manager** | Homepage announcements, banners, Instagram items, coupons, categories/collections, and website settings |
| **Analyst** | Read-only access to Overview analytics, orders, products, AI metrics, and audit logs |

## Daily Operations

1. **Adding Products & Multi-Variant Pricing**
   - Open **Products → Add New Garment**. Enter base SKU, category, fabric, MRP, selling price, and purchase cost (purchase cost is restricted to authorised administrators and never exposed to customers).
   - Add additional size/colour variants with individual SKUs, prices (e.g., M ₹899, XL ₹949, XXL ₹999), and stock counts.
   - Click **Upload + AI** on any product row to upload front/back imagery. The image is automatically validated, converted to WebP, and analysed by **SHAPE U Colour Intelligence**.

2. **Reviewing AI Colour Recommendations**
   - Open **AI Colour**. Any garment with low segmentation confidence, extreme lighting exposure, or complex multi-colour prints is flagged `REQUIRES REVIEW`.
   - Edit the dominant colour name, hex value, or styling explanation inline, then click **Save & Approve**, **Reject**, or **Regenerate CV Analysis**.

3. **Order Fulfilment & Inventory**
   - Stock is atomically reserved during checkout, permanently deducted upon payment confirmation (or COD placement), and automatically restored if an eligible order is cancelled.
   - Open **Orders** to transition statuses (`Confirmed → Processing → Packed → Shipped → Delivered`), generate printable invoices, or export CSVs.

4. **Configuring Brand Logo, WhatsApp, Shipping & Policies**
   - Open **Settings** to upload the official supplied **SHAPE U** logo, change the Business WhatsApp number (`+91 7708970473`), set shipping charges/free-shipping thresholds, toggle COD, and author Shipping, Return, Privacy, and Terms policies.
