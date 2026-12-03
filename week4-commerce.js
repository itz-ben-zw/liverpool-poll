const express = require("express");

module.exports = function week4Commerce(pool, { auth, adminOnly }) {
  const router = express.Router();
  const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
  const cleanCode = v => String(v || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g,"").slice(0,40);

  router.get("/promotions", asyncRoute(async (req,res) => {
    const r = await pool.query("select id,title,message,banner_text,link_url,starts_at,ends_at from public.store_promotions where active=true and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()) order by sort_order asc,id desc");
    res.json({promotions:r.rows});
  }));

  router.post("/coupons/validate", asyncRoute(async (req,res) => {
    const code=cleanCode(req.body?.code), subtotal=Number(req.body?.subtotal);
    if(!code || !Number.isFinite(subtotal) || subtotal<=0) return res.status(400).json({error:"Enter a valid discount code and order subtotal."});
    const r=await pool.query("select code,discount_type,discount_value,minimum_order,max_uses,used_count,starts_at,ends_at,active from public.discount_codes where code=$1",[code]);
    const c=r.rows[0];
    if(!c || !c.active || (c.starts_at && new Date(c.starts_at)>new Date()) || (c.ends_at && new Date(c.ends_at)<=new Date()) || (c.max_uses!==null && Number(c.used_count)>=Number(c.max_uses))) return res.status(404).json({error:"That discount code is invalid, expired or no longer available."});
    if(subtotal<Number(c.minimum_order||0)) return res.status(400).json({error:"This code requires a minimum order of $"+Number(c.minimum_order).toFixed(2)+"."});
    const discount=Math.min(subtotal,c.discount_type==="percent"?subtotal*Number(c.discount_value)/100:Number(c.discount_value));
    res.json({code:c.code,discount:Number(discount.toFixed(2)),subtotal:Number(subtotal.toFixed(2)),total:Number((subtotal-discount).toFixed(2)),description:c.discount_type==="percent"?Number(c.discount_value)+"% off":"$"+Number(c.discount_value).toFixed(2)+" off"});
  }));

  router.get("/admin/coupons",auth,adminOnly,asyncRoute(async(req,res)=>{
    const r=await pool.query("select id,code,discount_type,discount_value,minimum_order,max_uses,used_count,starts_at,ends_at,active,created_at from public.discount_codes order by created_at desc");
    res.json({coupons:r.rows});
  }));
  router.post("/admin/coupons",auth,adminOnly,asyncRoute(async(req,res)=>{
    const code=cleanCode(req.body?.code),type=String(req.body?.discountType||"percent"),value=Number(req.body?.discountValue),minimum=Number(req.body?.minimumOrder||0),maxUses=req.body?.maxUses===""||req.body?.maxUses==null?null:Number(req.body.maxUses),starts=req.body?.startsAt||null,ends=req.body?.endsAt||null;
    if(code.length<3 || !["percent","fixed"].includes(type) || !Number.isFinite(value) || value<=0 || (type==="percent"&&value>100) || !Number.isFinite(minimum) || minimum<0 || (maxUses!==null&&(!Number.isInteger(maxUses)||maxUses<1))) return res.status(400).json({error:"Check the code, discount, minimum order and usage limit."});
    if(starts&&ends&&new Date(starts)>=new Date(ends)) return res.status(400).json({error:"The expiry must be later than the start date."});
    try{const r=await pool.query("insert into public.discount_codes(code,discount_type,discount_value,minimum_order,max_uses,starts_at,ends_at,active) values($1,$2,$3,$4,$5,$6,$7,true) returning *",[code,type,value,minimum,maxUses,starts,ends]);res.status(201).json({coupon:r.rows[0],message:"Discount code created."});}
    catch(e){if(e.code==="23505")return res.status(409).json({error:"That discount code already exists."});throw e;}
  }));
  router.patch("/admin/coupons/:id",auth,adminOnly,asyncRoute(async(req,res)=>{
    const id=Number(req.params.id),active=req.body?.active;
    if(!Number.isSafeInteger(id)||id<1||typeof active!=="boolean")return res.status(400).json({error:"Invalid discount code update."});
    const r=await pool.query("update public.discount_codes set active=$1,updated_at=now() where id=$2 returning id,code,active",[active,id]);
    if(!r.rowCount)return res.status(404).json({error:"Discount code not found."});
    res.json({coupon:r.rows[0],message:"Discount code updated."});
  }));

  router.get("/admin/promotions",auth,adminOnly,asyncRoute(async(req,res)=>{
    const r=await pool.query("select id,title,message,banner_text,link_url,starts_at,ends_at,active,sort_order from public.store_promotions order by sort_order,id desc");
    res.json({promotions:r.rows});
  }));
  router.post("/admin/promotions",auth,adminOnly,asyncRoute(async(req,res)=>{
    const title=String(req.body?.title||"").trim(),message=String(req.body?.message||"").trim(),banner=String(req.body?.bannerText||"").trim(),link=String(req.body?.linkUrl||"").trim();
    if(!title||title.length>100||!message||message.length>300||banner.length>120||link.length>500|| (link&&!/^https:\/\//i.test(link)))return res.status(400).json({error:"Enter a title, message and a valid optional HTTPS link."});
    const r=await pool.query("insert into public.store_promotions(title,message,banner_text,link_url,active) values($1,$2,$3,$4,true) returning *",[title,message,banner||null,link||null]);
    res.status(201).json({promotion:r.rows[0],message:"Promotion published."});
  }));
  router.patch("/admin/promotions/:id",auth,adminOnly,asyncRoute(async(req,res)=>{
    const id=Number(req.params.id),active=req.body?.active;
    if(!Number.isSafeInteger(id)||id<1||typeof active!=="boolean")return res.status(400).json({error:"Invalid promotion update."});
    const r=await pool.query("update public.store_promotions set active=$1,updated_at=now() where id=$2 returning id,title,active",[active,id]);
    if(!r.rowCount)return res.status(404).json({error:"Promotion not found."});
    res.json({promotion:r.rows[0],message:"Promotion updated."});
  }));

  router.patch("/admin/orders/:id/status",auth,adminOnly,asyncRoute(async(req,res)=>{
    const id=Number(req.params.id),status=String(req.body?.status||"");
    if(!Number.isSafeInteger(id)||id<1||!["processing","dispatched","delivered","cancelled"].includes(status))return res.status(400).json({error:"Choose a valid fulfilment status."});
    const r=await pool.query("update public.orders set status=$1,updated_at=now() where id=$2 and payment_status='paid' and status not in ('cancelled','delivered') returning id,status",[status,id]);
    if(!r.rowCount)return res.status(409).json({error:"Only paid, open orders can be updated. Delivered or cancelled orders are locked."});
    res.json({order:r.rows[0],message:"Order tracking status updated."});
  }));

  router.get("/orders/:id",auth,asyncRoute(async(req,res)=>{
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:"Invalid order number."});
    const order=await pool.query("select id,total,subtotal,discount_code,discount_amount,status,payment_status,created_at,shipping_name from public.orders where id=$1 and user_id=$2",[id,req.user.id]);
    if(!order.rowCount)return res.status(404).json({error:"Order not found."});
    const items=await pool.query("select product_name,quantity,unit_price,(quantity*unit_price)::numeric(12,2) line_total from public.order_items where order_id=$1 order by id",[id]);
    const o=order.rows[0];res.json({...o,id:Number(o.id),orderNumber:"STND-"+new Date(o.created_at).getFullYear()+"-"+String(o.id).padStart(6,"0"),total:Number(o.total),subtotal:Number(o.subtotal??o.total),discountAmount:Number(o.discount_amount||0),items:items.rows.map(x=>({...x,quantity:Number(x.quantity),unitPrice:Number(x.unit_price),lineTotal:Number(x.line_total)}))});
  }));
  return router;
};
