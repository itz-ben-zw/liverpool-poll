(() => {
  "use strict";
  const $ = (s,root=document) => root.querySelector(s);
  const money = n => Number(n||0).toFixed(2);
  const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const api = async (url,options={}) => {const r=await fetch(url,{...options,credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({error:"Unexpected server response."}));if(!r.ok)throw Error(d.error||"Request failed.");return d};
  const style=document.createElement("style");
  style.textContent=`
    .w4-banner{padding:11px 18px;background:#111;color:#fff;text-align:center;font-size:10px;letter-spacing:.12em;text-transform:uppercase}
    .w4-coupon{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin:10px 0 14px}
    .w4-coupon input,.w4-panel input,.w4-panel select{min-width:0;width:100%;border:1px solid #ddd;background:#fff;padding:11px;font:12px inherit}
    .w4-coupon button,.w4-panel button{border:1px solid #111;background:#111;color:#fff;padding:10px 13px;font-size:10px;text-transform:uppercase;letter-spacing:.08em}
    .w4-note{font-size:10px;color:#666;line-height:1.5;margin:5px 0}
    .w4-panel{margin:22px 0;padding:18px;border:1px solid #ddd;background:#fafaf8}
    .w4-panel h3{font:700 22px var(--display,Arial);text-transform:uppercase;margin:4px 0 12px}
    .w4-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
    .w4-form label{display:grid;gap:5px;font-size:10px;color:#555}
    .w4-form .wide{grid-column:1/-1}
    .w4-list{display:grid;gap:7px;margin-top:12px}
    .w4-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;background:#fff;border:1px solid #e5e5e2;font-size:11px}
    .w4-row small{display:block;color:#777;margin-top:4px}
    .w4-row button,.w4-row select{max-width:150px;padding:7px;border:1px solid #ddd;background:#fff;font-size:10px}
    .w4-track{display:flex;gap:5px;flex-wrap:wrap;margin-top:9px}
    .w4-step{padding:5px 7px;background:#eee;color:#777;font-size:9px;text-transform:uppercase}
    .w4-step.done{background:#111;color:#fff}
    @media(max-width:480px){.w4-form{grid-template-columns:1fr}.w4-form .wide{grid-column:auto}.w4-panel{padding:13px}.w4-row{align-items:flex-start;flex-direction:column}}
  `;
  document.head.append(style);

  async function loadPromotions(){
    try{
      const {promotions=[]}=await api("/api/week4/promotions");
      if(!promotions.length)return;
      let banner=$("#w4PromotionBanner");
      if(!banner){banner=document.createElement("div");banner.id="w4PromotionBanner";banner.className="w4-banner";const hero=$(".hero")||$("main")||document.body;hero.parentNode.insertBefore(banner,hero);}
      banner.innerHTML=promotions.map(p=>p.link_url?'<a href="'+esc(p.link_url)+'" style="color:inherit;text-decoration:none">'+esc(p.banner_text||p.title)+" · "+esc(p.message)+"</a>":esc(p.banner_text||p.title)+" · "+esc(p.message)).join(" &nbsp; / &nbsp; ");
    }catch{}
  }

  function cartSubtotal(){
    try{return cart.reduce((sum,item)=>{const p=products.find(x=>Number(x.id)===Number(item.id));return sum+(p?Number(p.price)*Number(item.quantity):0)},0)}catch{return 0}
  }
  function mountCoupon(){
    const form=$("#checkout");if(!form||$("#w4Coupon"))return;
    const submit=form.querySelector('button[type="submit"],button:not([type]),input[type="submit"]');
    const box=document.createElement("div");box.id="w4Coupon";box.className="w4-coupon";
    box.innerHTML='<input name="discountCode" maxlength="40" autocomplete="off" placeholder="Discount code" aria-label="Discount code"><button type="button" id="w4ApplyCoupon">Apply</button><p class="w4-note" id="w4CouponMessage" style="grid-column:1/-1">Have a code? Apply it before placing your order.</p>';
    if(submit)submit.parentNode.insertBefore(box,submit);else form.append(box);
    $("#w4ApplyCoupon").addEventListener("click",async()=>{
      const input=box.querySelector("input"),msg=$("#w4CouponMessage"),code=input.value.trim();
      if(!code){msg.textContent="Enter a discount code first.";return}
      const button=$("#w4ApplyCoupon");button.disabled=true;msg.textContent="Checking code…";
      try{const d=await api("/api/week4/coupons/validate",{method:"POST",body:JSON.stringify({code,subtotal:cartSubtotal()})});msg.textContent=d.code+" applied: "+d.description+". You save $"+money(d.discount)+". Discount is confirmed at checkout.";input.value=d.code;}
      catch(e){msg.textContent=e.message}
      finally{button.disabled=false}
    });
  }

  const statuses=["pending_payment","processing","dispatched","delivered","payment_failed","cancelled"];
  function trackMarkup(status){
    const steps=["processing","dispatched","delivered"],idx=steps.indexOf(status);
    if(status==="payment_failed"||status==="cancelled"||status==="pending_payment")return '<div class="w4-track"><span class="w4-step done">'+esc(status.replace(/_/g," "))+'</span></div>';
    return '<div class="w4-track">'+steps.map((s,i)=>'<span class="w4-step '+(i<=idx?"done":"")+'">'+s+'</span>').join("")+'</div>';
  }
  async function showOrder(id){
    const box=document.createElement("div");box.className="w4-panel";box.innerHTML="<p>Loading order details…</p>";
    const list=$("#buyerOrderList");list?.prepend(box);
    try{
      const o=await api("/api/week4/orders/"+encodeURIComponent(id));
      box.innerHTML='<h3>'+esc(o.orderNumber)+'</h3><p class="w4-note">'+esc(o.created_at)+' · '+esc(o.payment_status)+'</p>'+trackMarkup(o.status)+'<div class="w4-list">'+o.items.map(i=>'<div class="w4-row"><span>'+esc(i.product_name)+' × '+i.quantity+'</span><b>$'+money(i.lineTotal)+'</b></div>').join("")+'</div><p class="w4-note">Subtotal $'+money(o.subtotal)+' · Discount '+(o.discountCode?esc(o.discountCode):"None")+' −$'+money(o.discountAmount)+'</p><strong>Total $'+money(o.total)+'</strong>';
    }catch(e){box.innerHTML="<p class='w4-note'>"+esc(e.message)+"</p>"}
  }
  function enhanceBuyerOrders(){
    const list=$("#buyerOrderList");if(!list)return;
    list.querySelectorAll(".inventory-item").forEach(row=>{
      if(row.querySelector("[data-w4-view]"))return;
      const label=row.querySelector("strong")?.textContent||"";
      const orderId=row.dataset.orderId||label.match(/#(\d+)/)?.[1];if(!orderId)return;
      const btn=document.createElement("button");btn.type="button";btn.textContent="View tracking";btn.dataset.w4View=orderId;btn.style.cssText="border:1px solid #111;background:#fff;padding:8px 10px;font-size:10px";
      row.append(btn);
    });
  }

  async function loadAdminTools(root){
    if($("#w4AdminTools",root))return;
    const anchor=$("#sellerOrders",root);if(!anchor)return;
    const panel=document.createElement("section");panel.id="w4AdminTools";panel.className="w4-panel";
    panel.innerHTML=`
      <h3>Discount codes</h3>
      <form id="w4CouponForm" class="w4-form">
        <label>Code<input name="code" maxlength="40" placeholder="WELCOME10" required></label>
        <label>Discount type<select name="discountType"><option value="percent">Percentage</option><option value="fixed">Fixed USD amount</option></select></label>
        <label>Discount value<input name="discountValue" type="number" min=".01" step=".01" required></label>
        <label>Minimum order (USD)<input name="minimumOrder" type="number" min="0" step=".01" value="0"></label>
        <label>Maximum uses<input name="maxUses" type="number" min="1" step="1" placeholder="Unlimited"></label>
        <button class="wide" type="submit">Create discount code</button>
      </form><div id="w4CouponList" class="w4-list">Loading codes…</div>
      <h3 style="margin-top:26px">Promotional banner</h3>
      <form id="w4PromotionForm" class="w4-form">
        <label>Promotion title<input name="title" maxlength="100" required></label>
        <label>Banner text<input name="bannerText" maxlength="120" placeholder="LIMITED TIME"></label>
        <label class="wide">Message<input name="message" maxlength="300" required></label>
        <label class="wide">Optional HTTPS link<input name="linkUrl" type="url" placeholder="https://..."></label>
        <button class="wide" type="submit">Publish promotion</button>
      </form><div id="w4PromotionList" class="w4-list">Loading promotions…</div>
      <p class="w4-note">Order status controls are shown alongside each paid order above.</p>`;
    anchor.insertAdjacentElement("afterend",panel);
    $("#w4CouponForm",panel).addEventListener("submit",async e=>{
      e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f));const b=f.querySelector("button");b.disabled=true;
      try{await api("/api/week4/admin/coupons",{method:"POST",body:JSON.stringify(d)});f.reset();await refreshCoupons(panel)}catch(err){alert(err.message)}finally{b.disabled=false}
    });
    $("#w4PromotionForm",panel).addEventListener("submit",async e=>{
      e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f));const b=f.querySelector("button");b.disabled=true;
      try{await api("/api/week4/admin/promotions",{method:"POST",body:JSON.stringify(d)});f.reset();await refreshPromotions(panel);await loadPromotions()}catch(err){alert(err.message)}finally{b.disabled=false}
    });
    await refreshCoupons(panel);await refreshPromotions(panel);
  }
  async function refreshCoupons(root){
    const box=$("#w4CouponList",root);try{const {coupons=[]}=await api("/api/week4/admin/coupons");box.innerHTML=coupons.length?coupons.map(c=>'<div class="w4-row"><span><b>'+esc(c.code)+'</b><small>'+(c.discount_type==="percent"?c.discount_value+"% off":"$"+money(c.discount_value)+" off")+' · Used '+c.used_count+(c.max_uses?"/"+c.max_uses:"")+'</small></span><button type="button" data-w4-coupon="'+c.id+'" data-active="'+(!c.active)+'">'+(c.active?"Deactivate":"Activate")+'</button></div>').join(""):"No discount codes created yet.";}catch(e){box.textContent=e.message}
  }
  async function refreshPromotions(root){
    const box=$("#w4PromotionList",root);try{const {promotions=[]}=await api("/api/week4/admin/promotions");box.innerHTML=promotions.length?promotions.map(p=>'<div class="w4-row"><span><b>'+esc(p.title)+'</b><small>'+esc(p.message)+' · '+(p.active?"Live":"Paused")+'</small></span><button type="button" data-w4-promotion="'+p.id+'" data-active="'+(!p.active)+'">'+(p.active?"Pause":"Activate")+'</button></div>').join(""):"No promotions published yet.";}catch(e){box.textContent=e.message}
  }
  function enhanceAdminOrders(root){
    const box=$("#sellerOrders",root);if(!box)return;
    box.querySelectorAll(".inventory-item").forEach(row=>{
      if(row.querySelector("[data-w4-status]"))return;
      const id=row.dataset.orderId;if(!id||row.dataset.paymentStatus!=="paid")return;
      const select=document.createElement("select");select.dataset.w4Status=id;
      [["processing","Processing"],["dispatched","Dispatched"],["delivered","Delivered"],["cancelled","Cancelled"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;select.append(o)});
      select.value=row.dataset.orderStatus||"processing";
      select.addEventListener("change",async()=>{select.disabled=true;try{await api("/api/week4/admin/orders/"+id+"/status",{method:"PATCH",body:JSON.stringify({status:select.value})});row.dataset.orderStatus=select.value;alert("Order tracking updated.");}catch(e){alert(e.message);select.value=row.dataset.orderStatus||"processing"}finally{select.disabled=false}});
      const actions=document.createElement("div");actions.className="inventory-actions";actions.append(select);row.append(actions);
    });
  }
  document.addEventListener("click",e=>{
    const view=e.target.closest("[data-w4-view]");if(view){showOrder(view.dataset.w4View);return}
    const coupon=e.target.closest("[data-w4-coupon]");if(coupon){api("/api/week4/admin/coupons/"+coupon.dataset.w4Coupon,{method:"PATCH",body:JSON.stringify({active:coupon.dataset.active==="true"})}).then(()=>refreshCoupons($("#w4AdminTools"))).catch(err=>alert(err.message));return}
    const promo=e.target.closest("[data-w4-promotion]");if(promo){api("/api/week4/admin/promotions/"+promo.dataset.w4Promotion,{method:"PATCH",body:JSON.stringify({active:promo.dataset.active==="true"})}).then(()=>{refreshPromotions($("#w4AdminTools"));loadPromotions()}).catch(err=>alert(err.message))}
  });
  const account=$("#accountBody");
  if(account){
    const observer=new MutationObserver(()=>{if($(".seller-dashboard",account)){loadAdminTools(account);enhanceAdminOrders(account)}enhanceBuyerOrders()});
    observer.observe(account,{childList:true,subtree:true});
  }
  const buyerObserver=$("#buyerOrderList");
  if(buyerObserver)new MutationObserver(enhanceBuyerOrders).observe(buyerObserver,{childList:true,subtree:true});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>{mountCoupon();loadPromotions()},{once:true});else{mountCoupon();loadPromotions()}
  window.addEventListener("pageshow",mountCoupon);
})();