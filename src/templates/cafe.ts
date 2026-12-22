// First Pour: cafes, coffee bars, bakeries. Looping video hero, six pages in one document
// (switched by the address hash), an order ticket and a catering estimate.
// Pictures and clips are our own renders in public/template-media (scripts/cafe-scene).
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{{business}} | Coffee bar in {{city}}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,500;12..96,700;12..96,800&display=swap">
<style>
:root{--green:#0F3328;--deep:#0A231B;--butter:#F2C94F;--red:#C43A1C;--milk:#FBF7EA;--ink:#14241D;--soft:#51625A;--line:#D8D6C4}
*{box-sizing:border-box;margin:0}html{-webkit-text-size-adjust:100%}
body{font:400 17px/1.6 "Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);background:var(--milk)}
h1,h2,h3{font-weight:800;line-height:.98;letter-spacing:-.035em;text-wrap:balance}
h1{font-size:clamp(46px,8.4vw,124px)}h2{font-size:clamp(36px,5.4vw,76px)}h3{font-size:24px;letter-spacing:-.02em;line-height:1.1}
a{color:inherit}img,video{display:block;width:100%;height:100%;object-fit:cover}
button,input,select{font:inherit;color:inherit}button{cursor:pointer}
:focus-visible{outline:3px solid var(--red);outline-offset:3px}
.w{max-width:1320px;margin:0 auto;padding:0 clamp(20px,4vw,56px)}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;z-index:50;background:#fff;padding:10px 16px}
.bar{position:sticky;top:0;z-index:20;background:var(--green);color:var(--milk)}
.bar .w{display:flex;align-items:center;gap:30px;height:68px}
.logo{font-weight:800;font-size:23px;letter-spacing:-.03em;text-decoration:none;margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
nav{display:flex;gap:26px}nav a{text-decoration:none;font-weight:500;font-size:16px;padding:8px 0;border-bottom:3px solid transparent}
nav a:hover,nav a[aria-current]{border-color:var(--butter)}
.open{display:flex;align-items:center;gap:9px;background:var(--butter);color:var(--ink);font-weight:700;font-size:15px;padding:0 18px;height:68px;text-decoration:none;white-space:nowrap}
.open:before{content:"";width:9px;height:9px;border-radius:50%;background:var(--ink)}.open.yes:before{background:#1C7A45;animation:pulse 2.4s infinite}
@keyframes pulse{50%{box-shadow:0 0 0 6px rgba(28,122,69,.22)}}
.burger{display:none;background:none;border:0;padding:12px 0;font-weight:700}
.btn{display:inline-flex;align-items:center;min-height:52px;padding:0 26px;background:var(--butter);color:var(--ink);font-weight:700;text-decoration:none;border:0;border-radius:4px;transition:transform .2s,background .2s}
.btn:hover{transform:translateY(-2px);background:#FFDB6B}.btn.red{background:var(--red);color:#fff}.btn.red:hover{background:#A92F14}
.line{font-weight:700;text-underline-offset:6px;text-decoration-thickness:2px}
.js .view{display:none}.js .view.on{display:block}.js .moved .view.on{animation:in .5s ease both}@keyframes in{from{opacity:0;transform:translateY(14px)}}
.hero{position:relative;height:calc(100svh - 68px);min-height:540px;max-height:980px;background:var(--deep);color:var(--milk);overflow:hidden}
.hero video{position:absolute;inset:0;object-position:72% 50%}
.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(76deg,rgba(8,28,21,.86) 0%,rgba(8,28,21,.5) 42%,rgba(8,28,21,0) 68%)}
.hero .w{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;justify-content:flex-end;padding-bottom:clamp(34px,6vh,72px)}
.hero p{max-width:36ch;font-size:20px;line-height:1.45;margin:22px 0 28px}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:14px 26px}
.hero h1 span{display:block;overflow:hidden;padding-bottom:.08em}.hero h1 b{display:block;font-weight:800;animation:up .9s cubic-bezier(.2,.8,.2,1) both}.hero h1 span+span b{animation-delay:.12s}
@keyframes up{from{transform:translateY(105%)}}
.pause{position:absolute;z-index:3;right:20px;bottom:20px;background:rgba(8,28,21,.72);color:var(--milk);border:0;border-radius:4px;padding:10px 14px;font-size:14px}
.pad{padding:clamp(72px,10vw,140px) 0}
.day{background:var(--butter);transition:background .6s}
.day .w{display:grid;grid-template-columns:1.1fr 1fr;gap:clamp(30px,6vw,96px);align-items:end}
.clock{font-size:clamp(84px,15vw,220px);font-weight:800;letter-spacing:-.06em;line-height:.82;font-variant-numeric:tabular-nums}
.day input[type=range]{width:100%;margin:34px 0 8px;accent-color:var(--green);height:30px}
.day .say{min-height:210px}.day .say p{font-size:20px;margin:16px 0 22px;max-width:38ch}
.pics{display:grid;grid-template-columns:5fr 4fr;gap:clamp(24px,4vw,64px);align-items:center}
.pics .f{aspect-ratio:4/5;overflow:hidden;background:var(--green)}.pics.flip .f{order:2}.pics p{margin:20px 0 26px;max-width:46ch;font-size:19px;color:var(--soft)}
.green{background:var(--green);color:var(--milk)}.green .pics p{color:#C9D6CB}
.wide{height:min(74vh,720px);background:var(--green)}
.top{padding-top:clamp(56px,8vw,110px);padding-bottom:clamp(36px,5vw,64px)}.top p{font-size:21px;max-width:44ch;margin-top:22px;color:var(--soft)}
.order{display:grid;grid-template-columns:1fr 340px;gap:clamp(30px,6vw,90px);align-items:start;padding-bottom:120px}
.board h2{font-size:38px;margin:0 0 10px}.board section{margin-bottom:56px}
.it{display:grid;grid-template-columns:1fr auto auto;gap:4px 20px;align-items:center;padding:15px 0;border-top:1px solid var(--line)}
.it b{font-size:20px;font-weight:700;letter-spacing:-.01em}.it small{display:block;font-size:15.5px;color:var(--soft)}.it i{font-style:normal;font-weight:500;font-variant-numeric:tabular-nums}
.add{width:44px;height:44px;border:2px solid var(--green);background:none;border-radius:4px;font-size:22px;line-height:1;font-weight:700}.add:hover{background:var(--green);color:var(--milk)}
.tix{position:sticky;top:92px;background:#fff;padding:26px 24px 34px;box-shadow:0 18px 50px rgba(15,51,40,.13);clip-path:polygon(0 0,100% 0,100% calc(100% - 10px),95% 100%,90% calc(100% - 10px),85% 100%,80% calc(100% - 10px),75% 100%,70% calc(100% - 10px),65% 100%,60% calc(100% - 10px),55% 100%,50% calc(100% - 10px),45% 100%,40% calc(100% - 10px),35% 100%,30% calc(100% - 10px),25% 100%,20% calc(100% - 10px),15% 100%,10% calc(100% - 10px),5% 100%,0 calc(100% - 10px))}
.tix ul{list-style:none;padding:0;margin:14px 0}.tix li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;font-variant-numeric:tabular-nums}
.tix li button{border:0;background:none;text-decoration:underline;font-size:14px;color:var(--soft);padding:8px 0 8px 8px}
.tot{display:flex;justify-content:space-between;font-weight:800;font-size:22px;border-top:2px solid var(--ink);padding-top:12px;margin-bottom:18px}
.tix .btn{width:100%;justify-content:center}.tix p{color:var(--soft);font-size:15.5px}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:clamp(24px,4vw,60px)}.three p{margin-top:10px;color:var(--soft)}
.calc{display:grid;grid-template-columns:1fr 1fr;gap:clamp(30px,6vw,90px);align-items:center}
.calc label,.form label{display:block;font-weight:700;margin-bottom:8px}.calc input{width:100%;accent-color:var(--butter);height:30px;margin-bottom:26px}
.sum{font-size:clamp(70px,11vw,150px);font-weight:800;letter-spacing:-.05em;line-height:.9;color:var(--butter);font-variant-numeric:tabular-nums}
.opts{display:flex;flex-wrap:wrap;gap:10px}.opts button{background:none;border:2px solid var(--milk);border-radius:4px;padding:11px 18px;font-weight:700}.opts [aria-pressed=true]{background:var(--milk);color:var(--ink)}
table{width:100%;border-collapse:collapse;font-size:19px}td{padding:14px 0;border-top:1px solid var(--line)}td+td{text-align:right;font-variant-numeric:tabular-nums}tr.now td{font-weight:800;color:var(--red)}
.form{display:grid;grid-template-columns:1fr 1fr;gap:20px;max-width:760px}.form input{width:100%;height:54px;padding:0 16px;border:2px solid var(--green);border-radius:4px;background:#fff}.form .full{grid-column:1/-1}
footer{background:var(--deep);color:var(--milk);padding:clamp(56px,8vw,100px) 0 40px}
footer .big{font-size:clamp(44px,10vw,150px);font-weight:800;letter-spacing:-.05em;line-height:.9;overflow-wrap:anywhere}
footer .row{justify-content:space-between;margin-top:46px;color:#C9D6CB}footer nav{flex-wrap:wrap}
.js .r{opacity:0;transform:translateY(26px);transition:opacity .8s,transform .8s cubic-bezier(.2,.8,.2,1)}.js .r.s{opacity:1;transform:none}
@media(max-width:940px){.hero video{height:62%;object-position:100% 50%}.bar .w{gap:16px;padding-right:0}.burger{display:block}.bar nav{display:none;position:absolute;left:0;right:0;top:68px;background:var(--green);flex-direction:column;gap:0;padding:8px 24px 28px}.bar nav.show{display:flex}.bar nav a{font-size:28px;font-weight:700;border:0;padding:9px 0}
.day .w,.pics,.order,.calc,.three{grid-template-columns:1fr}.pics.flip .f{order:0}.pics .f{aspect-ratio:1}.tix{position:static}.open{padding:0 14px;font-size:14px}.logo{font-size:20px}
.hero:after{background:linear-gradient(0deg,#0A231B 38%,rgba(10,35,27,.35) 50%,rgba(10,35,27,0) 62%)}.pause{top:16px;bottom:auto;right:16px}.day .say{min-height:0}}
@media(max-width:520px){.form{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){*,*:before{animation:none!important;transition:none!important}.js .r{opacity:1;transform:none}}
</style><script>document.documentElement.className="js"</script></head><body>
<a class="skip" href="#home">Skip to the page</a>
<header class="bar"><div class="w"><a class="logo" href="#home">{{business}}</a>
<button class="burger" aria-expanded="false" aria-controls="nav">Pages</button>
<nav id="nav" aria-label="Main"><a href="#menu">Menu</a><a href="#story">Our story</a><a href="#catering">Catering</a><a href="#jobs">Jobs</a></nav>
<a class="open" href="#visit">Hours and map</a></div></header>
<main>

<div class="view" id="v-home">
<section class="hero"><video id="clip" src="/template-media/cafe-hero.mp4" poster="/template-media/cafe-hero.jpg" muted loop playsinline autoplay preload="auto" aria-label="A cup of coffee steaming on the bar"></video>
<div class="w"><h1><span><b>Sit down.</b></span><span><b>Warm up.</b></span></h1>
<p>Small-batch espresso, a warm room and a long wooden bar in {{city}}. No rush on the table.</p>
<div class="row"><a class="btn" href="#menu">Start an order</a><a class="line" href="#visit">Find us</a></div></div>
<button class="pause" id="pause">Pause video</button></section>

<section class="day pad" id="day"><div class="w"><div><h2>What are you having at</h2><div class="clock" id="clock" aria-hidden="true">8:00</div>
<label for="hour" class="skip">Time of day</label><input id="hour" type="range" min="7" max="18" step="1" value="8"><div class="row" style="justify-content:space-between;font-weight:700"><span>7 am</span><span>6 pm</span></div></div>
<div class="say" aria-live="polite"><h3 id="pick" style="font-size:42px">Flat white</h3><p id="why">Double shot, silky milk, gone before the bus comes.</p><a class="btn red" href="#menu">See the full menu</a></div></div></section>

<section class="pad"><div class="w pics"><div class="f r"><video src="/template-media/cafe-pour.mp4" poster="/template-media/cafe-pour.jpg" muted loop playsinline autoplay preload="metadata" aria-label="Espresso pouring into a cup"></video></div>
<div class="r"><h2>Twenty-eight seconds, every time.</h2><p>We dial the grinder in before the doors open and taste it again at noon. If a shot runs long, it goes down the sink and we pull you another.</p><a class="line" href="#story">How we make it</a></div></div></section>

<section class="green pad"><div class="w pics flip"><div class="f r"><img src="/template-media/cafe-latte.jpg" alt="A latte with leaf art in a red cup, seen from above" loading="lazy"></div>
<div class="r"><h2>We will bring the bar to you.</h2><p>Coffee, tea and a baker's box for the office, the open house or the wedding morning. See a price before you call.</p><a class="btn" href="#catering">Price an event</a></div></div></section>
</div>

<div class="view" id="v-menu"><div class="w"><div class="top"><h1>The menu</h1><p>Tap the plus to build an order, then call it in. It will be on the bar when you get here.</p></div>
<div class="order"><div class="board" id="board"></div>
<aside class="tix" aria-label="Your order"><h3>Your order</h3><p id="none">Nothing yet. Add a drink and it shows up here.</p><ul id="list"></ul><div class="tot"><span>Total</span><span id="total">$0.00</span></div><a class="btn red" href="tel:{{tel}}">Call it in: {{phone}}</a></aside></div></div></div>

<div class="view" id="v-story"><div class="w top"><h1>A room that smells like the first pour</h1><p>{{business}} started with one second-hand machine and a habit of remembering names. The machine got an upgrade.</p></div>
<div class="wide"><img src="/template-media/cafe-shelves.jpg" alt="Green walls, yellow tile and shelves of cups behind the bar"></div>
<section class="pad"><div class="w three"><div class="r"><h3>Beans by the season</h3><p>One house espresso all year, and a filter coffee that changes when the harvest does. Ask what is in the hopper.</p></div><div class="r"><h3>Milk from up the road</h3><p>Ontario dairy, plus oat and soy at the same price. Nobody should pay extra for lunch-friendly milk.</p></div><div class="r"><h3>Baked before seven</h3><p>Scones, cookies and loaf cake come out of our own oven each morning. When they are gone, they are gone.</p></div></div></section>
<section class="pad" style="padding-top:0"><div class="w pics flip"><div class="f r"><img src="/template-media/cafe-window.jpg" alt="Morning light through the front window onto the wooden bar" loading="lazy"></div><div class="r"><h2>Take the window seat.</h2><p>It gets the sun until eleven. There are plugs under the bar, free wifi, and nobody will ask if you are finished.</p><a class="btn red" href="#visit">Hours and directions</a></div></div></section></div>

<div class="view" id="v-catering"><div class="w top"><h1>Coffee for the whole room</h1><p>From ten people in a boardroom to two hundred at a wedding. Move the slider for a starting price.</p></div>
<section class="green pad"><div class="w calc"><div><label for="ppl">How many people? <span id="pn">30</span></label><input id="ppl" type="range" min="10" max="200" step="5" value="30"><p style="font-weight:700;margin-bottom:10px">What should we bring?</p><div class="opts" id="opts"><button aria-pressed="true" data-p="4.5">Coffee and tea</button><button aria-pressed="false" data-p="5">Baked goods</button><button aria-pressed="false" data-p="6">Barista on site</button></div></div>
<div aria-live="polite"><div class="sum" id="sum">$135</div><p style="margin:16px 0 24px">Estimate before tax, delivery inside {{city}} included.</p><a class="btn" href="tel:{{tel}}">Book a date: {{phone}}</a></div></div></section>
<section class="pad"><div class="w pics"><div class="f r"><img src="/template-media/cafe-matcha.jpg" alt="A steaming cream-coloured cup on the bar" loading="lazy"></div><div class="r"><h2>We set up, pour and clean up.</h2><p>You get real cups or compostable ones, milk and sugar, and a person who knows how the urn works. Two days of notice is plenty for most orders.</p></div></div></section></div>

<div class="view" id="v-visit"><div class="w top"><h1>Come on in</h1><p>Your street address, {{city}}, Ontario. Bike rack out front, free parking behind the building.</p></div>
<section style="padding-bottom:clamp(72px,10vw,140px)"><div class="w pics"><div><table id="hours"></table><div class="row" style="margin-top:30px"><a class="btn red" href="tel:{{tel}}">Call {{phone}}</a></div></div><div class="f"><img src="/template-media/cafe-window.jpg" alt="The front window and the end of the bar"></div></div></section></div>

<div class="view" id="v-jobs"><div class="w top"><h1>Work the bar</h1><p>Steady shifts, shared tips and all the coffee you can sensibly drink. We will teach the latte art.</p></div>
<div class="w" style="padding-bottom:120px"><form class="form" id="job"><div><label for="n">Name</label><input id="n" autocomplete="name" required></div><div><label for="ph">Phone</label><input id="ph" type="tel" autocomplete="tel" required></div><div class="full"><label for="wy">When could you work?</label><input id="wy" placeholder="Weekday mornings, any weekend"></div><div class="full"><button class="btn red">Send it over</button> <span id="sent" role="status"></span></div></form></div></div>
</main>
<footer><div class="w"><div class="big">{{business}}</div><div class="row"><nav aria-label="Footer"><a href="#menu">Menu</a><a href="#story">Our story</a><a href="#catering">Catering</a><a href="#visit">Visit</a><a href="#jobs">Jobs</a></nav><span>{{city}}, Ontario</span><a href="tel:{{tel}}">{{phone}}</a></div></div></footer>
<script>
(function(){
var $=function(s){return document.querySelector(s)},all=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
var calm=matchMedia("(prefers-reduced-motion: reduce)").matches,vids=all("video"),paused=calm;
var name=$(".logo").textContent,titles={home:"Coffee bar",menu:"Menu",story:"Our story",catering:"Catering",visit:"Visit",jobs:"Jobs"};
function money(n){return "$"+n.toFixed(2)}
// each video only runs while it is on screen
function play(v,on){if(on&&!paused){var p=v.play();if(p)p.catch(function(){})}else v.pause()}
var vis=new IntersectionObserver(function(es){es.forEach(function(e){e.target.seen=e.isIntersecting;play(e.target,e.isIntersecting)})},{threshold:.1});
vids.forEach(function(v){if(calm)v.removeAttribute("autoplay");vis.observe(v)});
function label(){$("#pause").textContent=paused?"Play video":"Pause video"}label();
$("#pause").onclick=function(){paused=!paused;label();vids.forEach(function(v){play(v,v.seen)})};
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("s");io.unobserve(e.target)}})},{threshold:.15});
all(".r").forEach(function(e){io.observe(e)});
function nav(on){$("#nav").classList.toggle("show",on);$(".burger").setAttribute("aria-expanded",on)}
$(".burger").onclick=function(){nav(!$("#nav").classList.contains("show"))};
function go(first){var k=location.hash.slice(1);if(!titles[k])k="home";
all(".view").forEach(function(v){v.classList.toggle("on",v.id==="v-"+k)});
all(".bar a").forEach(function(a){if(a.getAttribute("href")==="#"+k)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});
document.title=titles[k]+" | "+name;nav(false);if(first!==true){$("main").classList.add("moved");scrollTo(0,0);var h=$("#v-"+k+" h1");h.tabIndex=-1;h.style.outline="none";h.focus({preventScroll:true})}}
addEventListener("hashchange",go);go(true);

var day={7:["Cortado","Small, strong and quick. You are not awake yet and that is fine."],8:["Flat white","Double shot, silky milk, gone before the bus comes."],9:["Cappuccino","Extra foam, a warm scone, ten quiet minutes."],10:["Filter coffee","Whatever is in season, refilled once on us."],11:["Matcha latte","Whisked to order. A softer lift than cup number three."],12:["Iced latte","Best next to a toasted sandwich."],13:["Americano","Lunch is over. The afternoon is not."],14:["Affogato","Espresso over vanilla ice cream. Technically a coffee."],15:["Chai","Black tea, ginger and cardamom, with a cookie on the saucer."],16:["Decaf flat white","All of the flavour and you still sleep tonight."],17:["Hot chocolate","Dark, thick and not only for the kids."],18:["Mint tea","Fresh leaves, big pot, last song on the speaker."]};
var tint=["#F6D77A","#F2C94F","#F2C94F","#F4CF5E","#F6D466","#F7D86F","#F5CB5A","#F3BD4C","#F0AE45","#EDA044","#E99548","#E58C4D"];
$("#hour").oninput=function(){var h=+this.value;$("#clock").textContent=(h>12?h-12:h)+":00";this.setAttribute("aria-valuetext",(h>12?h-12:h)+(h<12?" am":" pm"));$("#pick").textContent=day[h][0];$("#why").textContent=day[h][1];$("#day").style.background=tint[h-7]};

var menu=[["Espresso",[["Espresso","Two ounces, no apology",3.5],["Cortado","Equal parts shot and milk",4.5],["Flat white","Double shot, thin foam",5],["Latte","Twelve ounces, leaf on top",5.5],["Mocha","Dark chocolate from the bar",6]]],["Not espresso",[["Filter coffee","One refill included",3.75],["Matcha latte","Whisked when you order it",6.25],["Chai","Brewed here, not from a carton",5.5],["Pot of tea","Black, green or mint",4.25]]],["From the oven",[["Cheddar scone","Chives, flaky salt",4.75],["Brown butter cookie","Bigger than your hand",4],["Lemon loaf","Thick slice, thin glaze",4.5],["Toasted sandwich","Ask what is in it today",10.5]]]],cart={},price={};
menu.forEach(function(g){var s=document.createElement("section");s.innerHTML="<h2>"+g[0]+"</h2>"+g[1].map(function(i){price[i[0]]=i[2];return '<div class="it"><div><b>'+i[0]+"</b><small>"+i[1]+"</small></div><i>"+i[2].toFixed(2)+'</i><button class="add" data-n="'+i[0]+'" aria-label="Add '+i[0]+'">+</button></div>'}).join("");$("#board").appendChild(s)});
function draw(){var t=0,h="";Object.keys(cart).forEach(function(n){t+=cart[n]*price[n];h+="<li><span>"+cart[n]+" x "+n+'</span><button data-n="'+n+'" aria-label="Remove one '+n+'">Remove</button></li>'});$("#list").innerHTML=h;$("#none").hidden=!!h;$("#total").textContent=money(t)}
$("#board").onclick=function(e){var n=e.target.dataset.n;if(n){cart[n]=(cart[n]||0)+1;draw()}};
$("#list").onclick=function(e){var n=e.target.dataset.n;if(n){if(!--cart[n])delete cart[n];draw()}};

function est(){var p=+$("#ppl").value,r=0;all("#opts [aria-pressed=true]").forEach(function(b){r+=+b.dataset.p});$("#pn").textContent=p;$("#sum").textContent="$"+Math.round(p*r).toLocaleString("en-CA")}
$("#ppl").oninput=est;$("#opts").onclick=function(e){if(e.target.dataset.p){e.target.setAttribute("aria-pressed",e.target.getAttribute("aria-pressed")!=="true");est()}};
$("#job").onsubmit=function(e){e.preventDefault();$("#sent").textContent="This is a sample form, so nothing was sent."};

// hours, Sunday first, 24 hour clock
var hrs=[[8,17],[7,18],[7,18],[7,18],[7,18],[7,18],[8,18]],days=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function clock(h){return (h>12?h-12:h)+(h<12?" am":" pm")}
var now=new Date(new Date().toLocaleString("en-US",{timeZone:"America/Toronto"})),d=now.getDay(),t=now.getHours()+now.getMinutes()/60,o=$(".open");
if(t>=hrs[d][0]&&t<hrs[d][1]){o.textContent="Open until "+clock(hrs[d][1]);o.classList.add("yes")}else{var n=t<hrs[d][0]?d:(d+1)%7;o.textContent="Opens "+clock(hrs[n][0])}
$("#hours").innerHTML=[1,2,3,4,5,6,0].map(function(i){return "<tr"+(i===d?' class="now"':"")+"><td>"+days[i]+"</td><td>"+clock(hrs[i][0])+" to "+clock(hrs[i][1])+"</td></tr>"}).join("");
})();
</script></body></html>`;
export default html;
