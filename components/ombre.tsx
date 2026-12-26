"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** The moving blue background. A small shader draws the ribbon and the ripples; the CSS gradient under it is used where WebGL isn't available. */
const FRAG = `precision mediump float; uniform vec2 r; uniform float t; uniform vec3 p[8];
float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec2 u=gl_FragCoord.xy/r;u.y=1.-u.y;float a=r.x/r.y,lift=0.;
for(int i=0;i<8;i++){float g=t-p[i].z;if(p[i].z<=0.||g>2.6)continue;vec2 d=(u-p[i].xy)*vec2(a,1.);float l=length(d)+.0001,w=sin((l-g*.34)*46.)*exp(-pow((l-g*.34)*7.,2.))*exp(-g*1.5);u+=d/l*w*.03;lift+=w*.09;}
float s=t*.12;vec2 q=vec2(n(u*2.1+s),n(u*2.1+vec2(5.2,1.3)-s));float y=u.y+(q.y-.5)*.35;
float c=.53+.13*sin(y*3.1-.5+s*1.6)+.10*y+(q.x-.5)*.22;float w=mix(.15,.27,smoothstep(0.,1.,y))+.04*sin(s*2.+y*4.);
float v=1.-smoothstep(0.,1.,abs(u.x-c)/w);float deep=(1.-smoothstep(.0,.36,length((u-vec2(.56+.05*sin(s*2.),.06))*vec2(a*.7,1.))));
float low=1.-smoothstep(0.,.42,length((u-vec2(.68+.06*cos(s*1.7),.80+.05*sin(s*2.3)))*vec2(a*.62,1.)));
vec3 base=vec3(.902,.910,.922),pale=vec3(.72,.88,1.),sky=vec3(.35,.66,1.),blue=vec3(0.,.28,.945),navy=vec3(.03,.07,.24);
vec3 k=mix(base,pale,smoothstep(0.,.35,v));k=mix(k,sky,smoothstep(.25,.65,v));k=mix(k,blue,smoothstep(.55,1.,v)*.8);k=mix(k,blue,low*v);k=mix(k,navy,deep*smoothstep(.1,.8,v)*.92);
gl_FragColor=vec4(k+lift+(h(gl_FragCoord.xy)-.5)*.012,1.);}`;
const VERT = "attribute vec2 a; void main(){gl_Position=vec4(a,0.,1.);}";

export function Ombre() {
  const ref = useRef<HTMLCanvasElement>(null); const [on, setOn] = useState(false); const path = usePathname();
  const hidden = path.startsWith("/demo-press"); const calm = !["/", "/wallet", "/sign-in", "/sign-up", "/reset"].includes(path);
  useEffect(() => {
    const c = ref.current; const gl = c?.getContext("webgl", { antialias: false, alpha: false, failIfMajorPerformanceCaveat: true }); if (!c || !gl) return;
    const make = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!; gl.attachShader(prog, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, "a"); gl.vertexAttribPointer(gl.getAttribLocation(prog, "a"), 2, gl.FLOAT, false, 0, 0);
    const [r, t, p] = ["r", "t", "p"].map((x) => gl.getUniformLocation(prog, x)); const drops = new Float32Array(24); let at = 0; let lx = -1e3; let ly = -1e3; let id = 0; let last = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches; const t0 = performance.now() - 20_000; const now = () => (performance.now() - t0) / 1000;
    const draw = () => { gl.uniform2f(r!, c.width, c.height); gl.uniform1f(t!, still ? 20 : now()); gl.uniform3fv(p!, drops); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    // The picture is soft, so half resolution looks the same and costs a quarter.
    const size = () => { c.width = Math.max(1, Math.round(innerWidth * 0.5)); c.height = Math.max(1, Math.round(innerHeight * 0.5)); gl.viewport(0, 0, c.width, c.height); draw(); };
    const drop = (x: number, y: number) => { drops.set([(document.dir === "rtl" ? innerWidth - x : x) / innerWidth, y / innerHeight, now()], at * 3); at = (at + 1) % 8; lx = x; ly = y; };
    const move = (e: PointerEvent) => { if (Math.hypot(e.clientX - lx, e.clientY - ly) > 110) drop(e.clientX, e.clientY); }; const down = (e: PointerEvent) => drop(e.clientX, e.clientY);
    const loop = (n: number) => { id = requestAnimationFrame(loop); if (n - last < 32) return; last = n; draw(); };
    size(); setOn(true); addEventListener("resize", size); if (!still) { id = requestAnimationFrame(loop); addEventListener("pointermove", move, { passive: true }); addEventListener("pointerdown", down, { passive: true }); }
    return () => { cancelAnimationFrame(id); removeEventListener("resize", size); removeEventListener("pointermove", move); removeEventListener("pointerdown", down); };
  }, [hidden]);
  if (hidden) return null;
  return <div aria-hidden className={cn("ombre-bg transition-opacity duration-700", calm ? "opacity-40 max-md:opacity-25" : "max-md:opacity-35")}><canvas ref={ref} className={cn("absolute inset-0 size-full rtl:-scale-x-100 transition-opacity duration-500", !on && "opacity-0")} /></div>;
}
