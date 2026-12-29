/* كريزي كايرو — شارع قاهري 3D حقيقي Three.js + أصول CC0 (../shared3d) يملأ شاشة البداية الفارغة:
   مبانٍ Kenney على الجانبين، تاكسي وسيارات تتحرك في الشارع، مشاة على الرصيف في المفتوح
   (لا شخصية تحت مبنى). أثناء القيادة يختفي تمامًا ويبقى محرك WebGL الأصلي. */
(function(){'use strict';if(!window.THREE)return;
var KEY='crazyCairo3D',on=localStorage.getItem(KEY)!=='0';
var btn=document.createElement('button');btn.id='btn3d';btn.textContent='🧊 3D';
btn.style.cssText='position:fixed;z-index:99990;top:calc(64px + env(safe-area-inset-top));inset-inline-start:10px;min-width:56px;min-height:44px;border-radius:14px;border:2px solid rgba(255,255,255,.5);background:rgba(30,18,4,.88);color:#ffd166;font-weight:900;font-size:15px;padding:6px 10px';
document.body.appendChild(btn);
var renderer,scene,camera,frames=0,t0=performance.now(),cars=[],walkers=[],taxi=null;
function mat(c,r){return new THREE.MeshStandardMaterial({color:c,roughness:r==null?.8:r,metalness:.08})}
function box(w,h,d,c,x,y,z,p){var o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),typeof c==='object'?c:mat(c));o.position.set(x||0,y||0,z||0);o.castShadow=true;o.receiveShadow=true;(p||scene).add(o);return o}
function person(body,x,z,ph){var g=new THREE.Group();
 [-0.13,0.13].forEach(function(dx){box(.18,.5,.22,0x24304d,dx,.25,0,g)});
 box(.5,.62,.34,body,0,.82,0,g);
 var hd=new THREE.Mesh(new THREE.SphereGeometry(.24,14,12),mat(0xe8b48c,.6));hd.position.y=1.38;hd.castShadow=true;g.add(hd);
 box(.5,.1,.5,0x222222,0,1.56,0,g);
 g.position.set(x,0,z);g.userData={x:x,z:z,ph:ph};scene.add(g);walkers.push(g);return g}
function init(){
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.domElement.id='gl3d';
 renderer.domElement.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:2;pointer-events:none';
 document.body.appendChild(renderer.domElement);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
 scene=new THREE.Scene();scene.background=new THREE.Color(0xf2c98a);scene.fog=new THREE.Fog(0xf2d9ae,34,95);
 camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,.1,220);
 scene.add(new THREE.HemisphereLight(0xfff0d0,0x8a6a44,1.3));
 var sun=new THREE.DirectionalLight(0xffdf9e,2.5);sun.position.set(18,30,10);sun.castShadow=true;
 sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-30;sun.shadow.camera.right=30;sun.shadow.camera.top=30;sun.shadow.camera.bottom=-30;scene.add(sun);
 var asphalt=window.Shared3D?Shared3D.mat('asphalt',0x9aa4b8,3,26):mat(0x333a44);
 var pave=window.Shared3D?Shared3D.mat('pavement',0xe8dcc4,4,26):mat(0xb8a888);
 var road=new THREE.Mesh(new THREE.PlaneGeometry(11,130),asphalt);road.rotation.x=-Math.PI/2;road.position.set(0,0,-30);road.receiveShadow=true;scene.add(road);
 [-8.2,8.2].forEach(function(x){var sw=new THREE.Mesh(new THREE.PlaneGeometry(5.4,130),pave);sw.rotation.x=-Math.PI/2;sw.position.set(x,.06,-30);sw.receiveShadow=true;scene.add(sw)});
 for(var i=0;i<22;i++)box(.28,.03,2.2,0xffe9a8,0,.03,14-i*5.4,scene); // خطوط الطريق
 // مبانٍ على الجانبين فقط — الشارع والرصيف مفتوحان للسيارات والمشاة
 var names=['building-a','building-b','building-c','low-building-a','low-building-b','skyscraper-a'];
 for(var j=0;j<11;j++){[-1,1].forEach(function(side){
   var x=side*(12+(j%3)*1.4),z=10-j*8.5;
   // مبنى كود فوري بخامة PBR ونوافذ مضيئة (لا انتظار تحميل) + Kenney فوقه عند وصوله
   var bh=9+(j%4)*3.2,bm=window.Shared3D?Shared3D.mat(j%2?'plaster':'brick',j%2?0xf2ddba:0xe0b490,2,3):mat(0xd8b490);
   box(6.4,bh,6.4,bm,x,bh/2,z,scene);box(6.9,.5,6.9,0x8a5a3a,x,bh+.25,z,scene);
   for(var wy=1.6;wy<bh-1;wy+=1.9)for(var wz=-2;wz<=2;wz+=2){
     var win=new THREE.Mesh(new THREE.PlaneGeometry(.85,1.1),new THREE.MeshBasicMaterial({color:(j+wy+wz)%3?0xffe9a8:0x9fd4ef}));
     win.position.set(x-side*3.23,wy,z+wz);win.rotation.y=side>0?-Math.PI/2:Math.PI/2;scene.add(win)}
   box(2.6,.18,5.6,j%2?0xc0392b:0x2471a3,x-side*4.4,2.6,z,scene); // مظلة محل
   if(window.Shared3D&&j%2===0){(function(xx,zz){Shared3D.model('palm',function(g){g.position.set(xx,0,zz);g.scale.setScalar(2.3);scene.add(g)})})(side*7.6,z+3)}
 })}
 // برج القاهرة في الأفق
 var tower=new THREE.Group();var shaft=new THREE.Mesh(new THREE.CylinderGeometry(1.1,2.2,26,10),mat(0xd8c9a8));shaft.position.y=13;tower.add(shaft);
 var top=new THREE.Mesh(new THREE.CylinderGeometry(3.2,1.6,4.5,10),mat(0xc9a24b));top.position.y=28;tower.add(top);
 tower.position.set(-17,0,-78);scene.add(tower);
 // سيارات Kenney متحركة + تاكسي البطل في المقدمة
 function addCar(name,x,z,speed,scale,isTaxi){
   var holder=new THREE.Group();holder.position.set(x,0,z);holder.userData={x:x,z:z,speed:speed};scene.add(holder);cars.push(holder);
   if(isTaxi)taxi=holder;
   box(1.9,.62,4.3,isTaxi?0xffc21c:0x4a7ac9,0,.58,0,holder);box(1.65,.58,2.2,0x222a36,0,1.14,-.2,holder);box(1.7,.16,.5,0x111111,0,.28,1.9,holder);
   if(window.Shared3D)Shared3D.model(name,function(g){while(holder.children.length)holder.remove(holder.children[0]);g.scale.setScalar(scale);g.rotation.y=speed>0?0:Math.PI;holder.add(g)});
   return holder}
 addCar('taxi',-2.4,2,-6,1.15,true);
 addCar('sedan',2.4,-16,7,1.15,false);addCar('suv',-2.4,-34,-5,1.25,false);
 addCar('sedan',2.4,-52,8,1.15,false);addCar('taxi',2.4,14,6,1.15,false);
 // مشاة على الرصيف في المفتوح، أمام المباني لا تحتها
 var cols=[0xc0392b,0x2471a3,0x229954,0x7d3c98,0xd4820a,0x148f77];
 for(var k=0;k<8;k++)person(cols[k%cols.length],(k%2?6.4:-6.4),8-k*9,k*1.3);
 if(window.Shared3D){Shared3D.env(scene,renderer,'dusk',.7,false);Shared3D.credits();Shared3D.adaptive(renderer)}
 resize();addEventListener('resize',resize);apply();requestAnimationFrame(loop);
}
function resize(){if(!renderer)return;renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
function menuVisible(){var s=document.getElementById('scr-start');if(!s)return true;
 var cs=getComputedStyle(s);return cs.display!=='none'&&cs.visibility!=='hidden'&&parseFloat(cs.opacity||'1')>.05}
function apply(){btn.textContent=on?'🧊 3D':'🖼 2D';localStorage.setItem(KEY,on?'1':'0')}
btn.addEventListener('click',function(){on=!on;apply()});
function loop(now){requestAnimationFrame(loop);if(!renderer)return;
 var show=on&&menuVisible();
 renderer.domElement.style.display=show?'block':'none';
 if(!show)return;frames++;
 var t=(now-t0)/1000;
 cars.forEach(function(c){c.position.z+=c.userData.speed*.016;
   if(c.position.z>26)c.position.z=-82;if(c.position.z<-86)c.position.z=24;
   c.position.y=Math.abs(Math.sin(t*9+c.userData.x))*.02});
 walkers.forEach(function(w){w.position.z=w.userData.z+Math.sin(t*.45+w.userData.ph)*3.2;
   w.position.y=Math.abs(Math.sin(t*6+w.userData.ph))*.07;
   w.rotation.y=Math.cos(t*.45+w.userData.ph)>0?0:Math.PI});
 camera.position.set(Math.sin(t*.16)*4.2,5.2+Math.sin(t*.23)*.8,17.5);
 camera.lookAt(0,2.2,-18);
 renderer.render(scene,camera);
}
window.__scene3d={get frames(){return frames},get on(){return on}};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
