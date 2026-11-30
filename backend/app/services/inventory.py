"""Transactional inventory management preventing overselling."""
from typing import Optional
from fastapi import HTTPException
from sqlalchemy.orm import Session
from app.models.models import InventoryTransaction, ProductVariant


def adjust_variant_stock(
    db: Session,
    variant: ProductVariant,
    quantity_delta: int,
    transaction_type: str,
    reference_type: Optional[str] = None,
    reference_id: Optional[str] = None,
    supplier_name: Optional[str] = None,
    unit_cost_paise: Optional[int] = None,
    notes: Optional[str] = None,
    performed_by: Optional[str] = None,
) -> InventoryTransaction:
    new_stock = (variant.stock_quantity or 0) + quantity_delta
    if new_stock < 0:
        raise HTTPException(
            status_code=409,
            detail=f"Insufficient stock for SKU {variant.sku} ({variant.colour_name} / {variant.size}).",
        )
    variant.stock_quantity = new_stock
    tx = InventoryTransaction(
        variant_id=variant.id,
        transaction_type=transaction_type,
        quantity_delta=quantity_delta,
        stock_after=new_stock,
        reference_type=reference_type,
        reference_id=reference_id,
        supplier_name=supplier_name,
        unit_cost_paise=unit_cost_paise,
        notes=notes,
        performed_by=performed_by,
    )
    db.add(tx)
    return tx


def reserve_stock_for_order(db: Session, variant_id: str, quantity: int, order_id: str) -> ProductVariant:
    """Lock variant row (SELECT FOR UPDATE on PostgreSQL) and reserve stock atomically."""
    query = db.query(ProductVariant).filter(ProductVariant.id == variant_id)
    if db.bind and db.bind.dialect.name != "sqlite":
        query = query.with_for_update()
    variant = query.first()
    if not variant or not variant.is_available:
        raise HTTPException(status_code=409, detail="Selected product variant is currently unavailable.")
    if variant.available_stock < quantity:
        raise HTTPException(
            status_code=409,
            detail=f"Only {variant.available_stock} unit(s) left for {variant.colour_name} / {variant.size}.",
        )
    variant.reserved_quantity = (variant.reserved_quantity or 0) + quantity
    db.add(
        InventoryTransaction(
            variant_id=variant.id,
            transaction_type="reserve",
            quantity_delta=0,
            stock_after=variant.stock_quantity,
            reference_type="order",
            reference_id=order_id,
            notes=f"Reserved {quantity} unit(s) for checkout",
        )
    )
    return variant


def finalize_reserved_stock(db: Session, variant_id: str, quantity: int, order_id: str) -> None:
    """Convert reserved stock into permanent deduction when order is confirmed/paid."""
    query = db.query(ProductVariant).filter(ProductVariant.id == variant_id)
    if db.bind and db.bind.dialect.name != "sqlite":
        query = query.with_for_update()
    variant = query.first()
    if not variant:
        return
    deduct_reserved = min(variant.reserved_quantity or 0, quantity)
    variant.reserved_quantity = max(0, (variant.reserved_quantity or 0) - deduct_reserved)
    if variant.stock_quantity < quantity:
        raise HTTPException(status_code=409, detail=f"Stock conflict for SKU {variant.sku}.")
    variant.stock_quantity -= quantity
    db.add(
        InventoryTransaction(
            variant_id=variant.id,
            transaction_type="deduct",
            quantity_delta=-quantity,
            stock_after=variant.stock_quantity,
            reference_type="order",
            reference_id=order_id,
            notes=f"Order confirmed: deducted {quantity} unit(s)",
        )
    )


def restore_stock_on_cancellation(
    db: Session,
    variant_id: str,
    quantity: int,
    order_id: str,
    was_deducted: bool,
    actor_id: Optional[str] = None,
) -> None:
    query = db.query(ProductVariant).filter(ProductVariant.id == variant_id)
    if db.bind and db.bind.dialect.name != "sqlite":
        query = query.with_for_update()
    variant = query.first()
    if not variant:
        return
    if was_deducted:
        variant.stock_quantity += quantity
        delta = quantity
        tx_type = "cancel_restore"
    else:
        variant.reserved_quantity = max(0, (variant.reserved_quantity or 0) - quantity)
        delta = 0
        tx_type = "release"
    db.add(
        InventoryTransaction(
            variant_id=variant.id,
            transaction_type=tx_type,
            quantity_delta=delta,
            stock_after=variant.stock_quantity,
            reference_type="order",
            reference_id=order_id,
            notes="Stock restored after order cancellation",
            performed_by=actor_id,
        )
    )
