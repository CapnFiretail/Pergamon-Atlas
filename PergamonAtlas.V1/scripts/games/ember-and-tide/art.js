// Original Moonwell artwork. Cache the masonry and distant landscape once.
// The card uses the same spirit portraits and temple as the playing field.
(function (r) {
  'use strict';
  const light = ['#ffb541','#45ecff','#d384ff'];
  const deep = ['#ff4819','#1474ef','#9129ea'];
  const gold = '#ffdd89', ink = '#0a1325';
  function brush(c) {
    function fill(color) { c.fillStyle=color; c.fill(); }
    function rect(x,y,w,h,color) { c.fillStyle=color; c.fillRect(x,y,w,h); }
    function oval(x,y,w,h,color) {
      c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); fill(color);
    }
    function poly(color,...pts) {
      c.beginPath();
      for (let i=0;i<pts.length;i+=2) c.lineTo(pts[i],pts[i+1]);
      fill(color);
    }
    function wash(y,h,...colors) {
      const g=c.createLinearGradient(0,y,0,y+h);
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
      return g;
    }
    function glow(x,y,size,color) {
      const g=c.createRadialGradient(x,y,0,x,y,size);
      g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
      rect(x-size,y-size,size*2,size*2,g);
    }
    function rune(x,y,size,color,n) {
      c.save(); c.translate(x,y); c.scale(size,size);
      for (let i=0;i<=n;i++) {
        const a=(i-n/2)*0.64;
        poly(color,a,-0.8,a+0.23,0,a,0.8,a-0.23,0);
      }
      c.restore();
    }
    function spirit(i,x,y,dir,stride,t) {
      c.save(); c.translate(x,y); c.scale(dir,1);
      glow(0,-18,44,deep[i]+'aa');
      for (const side of [-1,1]) {
        oval(side*6+side*stride*3,-3-Math.max(0,side*stride*4),5,3,light[i]);
        oval(side*13,-12+side*stride*3,3,4,light[i]);
      }
      c.translate(0,Math.sin(t*4)*1.1);
      const flick=2*Math.sin(t*7);
      c.beginPath(); c.moveTo(0,-4);
      c.bezierCurveTo(-15,-4,-19,-19,-11,-30);
      if (i===0) {
        c.quadraticCurveTo(-11,-24,-8,-23);
        c.bezierCurveTo(-10,-35,1,-35,-1+flick,-45);
        c.quadraticCurveTo(10,-37,7,-28);
        c.quadraticCurveTo(12,-29,12,-34);
      } else {
        c.bezierCurveTo(-4,-38,5+flick,-36,6+flick,-44);
        c.quadraticCurveTo(6,-35,12,-27);
      }
      c.bezierCurveTo(18,-18,15,-4,0,-4);
      fill(wash(-42,39,deep[i],light[i],i?'#c3ffff':'#fff492'));
      oval(2,-17,11,9,i?'#08335f':'#67202a');
      for (const a of [-2,7]) {
        oval(a,-17,1.8,3.4,'#fffde7');
        oval(a+1,-18,0.8,1.2,light[i]);
      }
      oval(-7,-23,2.6,1.2,'#ffffffaa');
      for (let j=0;j<3;j++) {
        const u=(j/3+t*0.7)%1;
        oval(-11+6*Math.sin(j+t),-27-u*20,1.6-u,2-u,light[i]);
      }
      c.restore();
    }
    function temple() {
      let seed=423;
      const rand=()=> (seed=seed*16807%2147483647)/2147483647;
      rect(0,0,1000,600,wash(0,600,'#102444','#266175','#11213e','#061426'));
      glow(405,48,300,'#49e5ef88');
      oval(405,65,39,39,'#b9f6ed');
      oval(420,53,35,35,'#438899');
      for (let j=0;j<320;j++) oval(rand()*1000,rand()*550,rand()*1.4,1,'#c7fff780');
      for (let i=0;i<45;i++) {
        const x=i*24, y=110+rand()*300;
        rect(x,y,38,600-y,'#14334b');
        poly('#14334b',x-6,y,x+19,y-42,x+44,y);
        rect(x+16,y-6,4,46,'#4c9399');
      }
      for (let x=-100;x<1100;x+=200) {
        rect(x-22,0,44,600,wash(0,600,'#172339','#101b31'));
        for (let j=0;j<4;j++) {
          const y=j*140;
          for (const side of [-1,1]) {
            poly('#111f34',x,y,x+side*96,y,x+side*58,y+21,x+side*24,y+74);
            rect(x+side*15-2,y,4,140,'#304154');
          }
          rect(x-29,y+48,58,9,'#354655');
          rect(x-25,y+57,50,5,'#091729');
          rect(x-7,y+67,14,51,'#081829');
          rune(x,y+91,12,'#426371',1);
        }
      }
      rect(0,0,1000,600,wash(0,600,'#03112811','#07112799'));
      for (const x of [30,198,314,577,823,966]) {
        const len=22+rand()*70;
        rect(x,0,2,len,'#776143');
        glow(x,len,60,'#ff842788');
        poly(gold,x,len-12,x+6,len,x,len+12,x-6,len);
        oval(x,len,3,7,'#fffcd1');
      }
      for (const [x,y,w] of r.floors) {
        rect(x,y,w,24,ink);
        for (let a=x;a<x+w;a+=48) {
          const width=Math.min(47,x+w-a);
          rect(a,y+3,width,16,wash(y,18,'#798184','#404c61','#263348'));
          rect(a+2,y+5,width-3,2,'#a9b49b66');
          if (width>24) poly('#192939',a+12,y+4,a+18,y+4,a+16,y+9,a+21,y+13);
          if (rand()<0.46) {
            for (let k=0;k<5;k++) {
              const b=a+k*6, len=rand()*36;
              rect(b,y+17,1,len,'#1e685e');
              for (let m=0;m<len;m+=7) poly('#26816c',b,y+17+m,b+5,y+17+m,b,y+24+m);
            }
          }
        }
        rect(x,y,w,3,'#d6bd84');
        rect(x,y+3,w,1,'#77613f');
      }
      for (let i=0;i<130;i++) {
        const x=rand()*1000;
        poly('#0a2030',x-15,0,x+15,0,x,rand()*24);
      }
      for (const [x,y,sign] of [[880,531,1],[122,391,-1],[880,251,1]]) {
        // Point back into the room from the takeoff edge of the next step.
        const edge=x+sign*64;
        poly(gold,edge-sign*7,y-62,edge+sign*4,y-69,edge+sign*4,y-55);
        for (let i=0;i<2;i++) {
          const h=y-i*12;
          poly(gold,x-10,h,x,h-9,x+10,h,x,h-4);
        }
        const a=x-sign*32;
        poly(gold,a-sign*7,y-8,a+sign*4,y,a-sign*7,y+8);
      }
    }
    function gem(x,y,i) {
      glow(x,y,23,light[i]+'77');
      poly('#fff9dc',x,y-12,x+10,y-2,x,y+13,x-10,y-2);
      poly(light[i],x,y-10,x+8,y-2,x,y+10,x-8,y-2);
      poly(deep[i],x-8,y-2,x,y+10,x+8,y-2);
      poly('#ffffffaa',x,y-10,x,y+8,x-4,y-2);
    }
    function room(s,t) {
      for (let n=0;n<42;n++) {
        const x=(n*137+12*Math.sin(n+t))%1000;
        const y=600-(n*83+t*13)%600;
        oval(x,y,1.3,1.3,'#fff6bc99');
      }
      r.pools.forEach(([x,y,w,i])=>{
        glow(x+w/2,y,65,deep[i]+'77');
        rect(x,y,w,21,wash(y,21,light[i],deep[i],ink));
        for (let a=0;a<w;a+=3) {
          const h=3+2*Math.sin(t*6+a/7);
          rect(x+a,y-h,3,h+2,light[i]);
        }
        for (let j=0;j<9;j++) {
          const u=(t*0.7+j*0.37)%1;
          oval(x+w*(j+0.5)/9,y-u*24,1.6-u,2.3-u,light[i]);
        }
      });
      r.exits.forEach((x,i)=>{
        const active=r.atDoor(s.players[i],i);
        glow(x,94,68,deep[i]+'88');
        for (const [a,color] of [[32,ink],[29,light[i]],[26,ink],[21,active?light[i]:deep[i]+'55']]) {
          oval(x,86,a,a,color); rect(x-a,86,a*2,54,color);
        }
        gem(x,85,i);
      });
      r.locks.forEach(([x,y,a,b,holder],n)=>{
        const up=r.open(s,n);
        [a,b].forEach((cx,i)=>{
          const lit=r.pressed(s,n,i)||s.latched[n];
          glow(cx,y,lit?50:27,light[i]+'88');
          rect(cx-30,y-6,60,9,ink);
          rect(cx-27,y-(lit?1:5),54,5,lit?gold:light[i]);
          rune(cx,y-29,12,lit?gold:light[i],n);
        });
        if (!up) {
          for (let k=-1;k<=1;k++) {
            rect(x+k*9-3,y-118,6,111,'#9a6948');
            rect(x+k*9-3,y-118,2,111,gold);
            poly(gold,x+k*9-4,y-9,x+k*9+4,y-9,x+k*9,y);
          }
        }
        const cy=y-(up?103:58);
        poly(gold,x,cy-20,x+19,cy,x,cy+20,x-19,cy);
        poly(ink,x,cy-17,x+16,cy,x,cy+17,x-16,cy);
        rune(x,cy,13,up?gold:light[holder]||'#fff',n);
      });
      r.gems.forEach(([x,y,i],n)=>{
        if (!s.taken[n]) return gem(x,y+Math.sin(t*3+n)*3,i);
        const age=(s.ticks-s.taken[n])/55;
        if (age>=1) return;
        for (let k=0;k<8;k++) {
          const angle=k*Math.PI/4;
          oval(x+Math.cos(angle)*age*32,y+Math.sin(angle)*age*30-age*18,
            3*(1-age),3*(1-age),light[i]);
        }
      });
      s.players.forEach((p,i)=>{
        if (p.ground) oval(p.x,p.y,15,3,'#080d1dbb');
        spirit(i,p.x,p.y,p.dir,p.ground?(p.moving?Math.sin(t*20):0):1,t);
      });
    }
    return { temple,room,spirit,gem,glow };
  }
  r.renderer = canvas => {
    const layer=document.createElement('canvas');
    layer.width=2000; layer.height=1200;
    const bg=layer.getContext('2d');
    bg.scale(2,2); brush(bg).temple();
    const c=canvas.getContext('2d'), art=brush(c);
    return s=>{
      c.setTransform(canvas.width/1000,0,0,canvas.height/600,0,0);
      c.drawImage(layer,0,0,1000,600);
      art.room(s,s.ticks*0.008);
    };
  };
  r.portrait = c=>{
    const art=brush(c);
    c.save(); c.scale(1.9,1.9); c.translate(-329,0); art.temple(); c.restore();
    for (const i of [0,1]) {
      c.save(); c.translate(174+292*i,520); c.scale(9,9);
      art.spirit(i,0,0,i?-1:1,0,1+i); c.restore();
      c.save(); c.translate(80+480*i,105); c.scale(3,3); art.gem(0,0,i); c.restore();
    }
  };
})(window.Moonwell);
