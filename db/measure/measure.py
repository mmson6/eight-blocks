# How the timings in docs/ARCHITECTURE.md ("Performance") were taken.
#   createdb eb_measure, pnpm db:migrate, psql eb_measure -f db/measure/load.sql, then: python3 db/measure/measure.py
# Runs each query five times as the actor a request would use and prints the median of planning plus execution.
import subprocess,re,statistics,os,json
def psql(q):
    r=subprocess.run(['psql','-At','-q',os.environ.get('MEASURE_URL','postgres://localhost/eb_measure'),'-c',q],capture_output=True,text=True)
    if r.returncode: raise SystemExit(r.stderr[:600]+'\n'+q[:300])
    return r.stdout
shop=psql("select r.id from roastery r join roastery_member m on m.roastery_id=r.id where m.user_id='owner500'").strip()
def run(name,role,user,q,show=False):
    ts=[];plan=''
    for i in range(5):
        out=psql(f"begin; select set_config('role','{role}',true), set_config('app.user_id','{user}',true), set_config('app.checkout_id','',true), set_config('app.support_roastery_id','',true); explain (analyze, buffers off) {q}; rollback;")
        ts.append(float(re.search(r'Execution Time: ([\d.]+)',out).group(1))+float(re.search(r'Planning Time: ([\d.]+)',out).group(1))); plan=out
    print(f'{statistics.median(ts):8.2f} ms  {name}')
    if show or statistics.median(ts)>60: print('\n'.join('      '+l for l in plan.split('\n')[4:26]))
run('customer: my last 20 orders, no filter of its own','eb_app','user777','select id, number, status from orders order by created_at desc limit 20')
run('customer: my last 20 orders, filtered','eb_app','user777',"select id, number, status from orders where user_id='user777' order by created_at desc limit 20")
run('staff: last 50 orders, no filter of its own','eb_app','staff500','select id, number, status from orders order by created_at desc limit 50')
run('staff: last 50 orders, filtered','eb_app','staff500',f"select id, number, status from orders where roastery_id='{shop}' order by created_at desc limit 50")
run('staff: open orders of the shop','eb_app','staff500',f"select id, number, status from orders where roastery_id='{shop}' and status in ('placed','scheduled','roasted','ready') order by created_at limit 100")
run('visitor: published coffees of a shop','eb_app','',f"select p.id, p.name, v.size_label, v.price_cents from product p join product_variant v on v.product_id=p.id where p.roastery_id='{shop}'")
W="'2027-04-05','2027-04-11'"
run('owner: orders of one week (amounts)','eb_app','owner500',f"select * from app_order_amounts('{shop}',{W})")
run('owner: bags of one week','eb_app','owner500',f"select * from app_order_bags('{shop}',{W})")
run('owner: a quarter for the tax sheet, by day paid','eb_app','owner500',f"select sum(subtotal_cents), sum(tax_cents) from app_order_amounts('{shop}','2027-01-01','2027-03-31','paid')")
run('owner: refunds of a quarter','eb_app','owner500',f"select * from app_order_refunds('{shop}','2027-01-01','2027-03-31','paid')")
run('owner: two years of typed totals','eb_app','owner500',"select place, starts_on, amount_cents from sales_total order by starts_on")
run('owner: costs of a year','eb_app','owner500',"select category, sum(amount_cents) from expense where paid_on >= '2026-04-01' group by category")
run('owner: the last 60 reviews','eb_app','owner500',"select week_start, numbers from weekly_review order by week_start desc limit 60")
run('owner: a year of orders from their own store','eb_app','owner500',"select date_trunc('week', sold_at), sum(amount_cents) from imported_order where sold_at >= '2026-04-01' group by 1")
run('nightly job: one shop, one week','eb_numbers','',f"select o.subtotal_cents, o.fee_cents, t.card_fee_cents from orders o join order_transfer t on t.order_id=o.id where o.roastery_id='{shop}' and t.released_at >= '2027-04-05' and t.released_at < '2027-04-12'")
