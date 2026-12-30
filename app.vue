<script setup lang="ts">
import { Trophy, GitFork, Swords, Users, Maximize, Minimize, MapPin, CalendarDays, Search, Bot, ChevronDown, Radio, X, Medal, Cpu, Zap, Shield, Ghost, Flame, Hexagon, Skull } from 'lucide-vue-next'
type Match={a:number,b:number,x:number,y:number,arena:number,state:string}
type Category={name:string,teams:string[][],matches:Match[]}
const data=ref<Category[]>([])
const offline=ref(false)
const index=ref(0), tab=ref(0), query=ref(''), projected=ref(false)
const dialog=ref<HTMLDialogElement>(), selected=ref(0)
const tabs=['Clasificación','Llaves','Combates','Participantes']
const icons=[Zap,Skull,Shield,Flame,Ghost,Cpu,Hexagon,Bot]
let timer:number, revision=''
async function refresh(){
 try {
 const response=await fetch('/torneo.json',{cache:'no-cache'})
 if(!response.ok) throw Error()
 const raw=await response.text()
 if(raw!==revision){
 const next:Category[]=JSON.parse(raw)
 if(!next.length || next.some(c=>!c.teams?.length || !Array.isArray(c.matches))) throw Error()
 data.value=next
 if(!next[index.value])index.value=0
 revision=raw
 }
 offline.value=false
 }catch{offline.value=true}
}
onMounted(()=>{refresh();timer=window.setInterval(refresh,15000)})
onUnmounted(()=>clearInterval(timer))
const category=computed(()=>data.value[index.value])
const matches=computed(()=>category.value?.matches||[])
const teams=computed(()=>category.value?.teams||[])
const live=computed(()=>matches.value.filter(m=>m.state==='En vivo'))
const finished=computed(()=>matches.value.filter(m=>m.state==='Finalizado'))
const rows=computed(()=>teams.value.map(([name,school],id)=>{
 const games=finished.value.filter(m=>m.a===id||m.b===id)
 const diff=games.map(m=>m.a===id?m.x-m.y:m.y-m.x)
 const wins=diff.filter(n=>n>0).length
 return {id,name,school,wins,lost:games.length-wins,played:games.length,delta:diff.reduce((a,b)=>a+b,0),points:wins*3}
}).sort((a,b)=>b.points-a.points||b.delta-a.delta).map((r,i)=>({...r,rank:i+1})))
const filtered=computed(()=>rows.value.filter(r=>(r.name+' '+r.school).toLowerCase().includes(query.value.trim().toLowerCase())))
function detail(id:number){selected.value=id;dialog.value?.showModal()}
watch([tab,index],()=>{query.value='';dialog.value?.close()})
</script>
<template>
<div :class="{projected}">
<header><div class="wrap flex">
<div class="brand"><img src="/club.jpeg" alt="Club de robótica"></div>
<strong>CRITLA</strong><span class="sub">Sistema de clasificación</span>
<button class="outline" @click="projected=!projected"><component :is="projected?Minimize:Maximize"/>{{projected?'Salir':'Proyección'}}</button>
<div class="logos"><img src="/tec.png" alt="TecNM"><img src="/itt.webp" alt="Instituto Tecnológico de Tlalnepantla"></div>
</div></header>
<main class="wrap">
<section class="hero">
<div class="art"></div>
<div class="intro">
<div class="eyebrow">TORNEO DE MINISUMO</div>
<h1>LAGARTRONIX <em>2027</em></h1>
<div class="meta flex"><MapPin/> TecNM · Campus Tlalnepantla <span>Demo</span></div>
</div></section>
<p v-if="offline" role="alert">Sin conexión con los resultados. Se reintentará en 15 segundos.</p>
<template v-if="category">
<nav class="flex"><button v-for="(t,i) in tabs" :key="t" :aria-pressed="tab===i" @click="tab=i"><component :is="[Trophy,GitFork,Swords,Users][i]"/>{{t}}</button>
<label><Bot/><select v-model="index" aria-label="Categoría"><option v-for="(cat,i) in data" :key="cat.name" :value="i">{{cat.name}}</option></select><ChevronDown/></label></nav>
<div class="grid">
<section class="panel">
<div class="title flex"><h2>{{tab===0?'Clasificación general':tabs[tab]}}</h2>
<label v-if="tab===0||tab===3"><Search/><input v-model="query" placeholder="Buscar robot..." aria-label="Buscar robot o institución" type="search"></label></div>
<div v-if="tab===0||tab===3" class="scroll"><table>
<thead><tr><th v-if="!tab">Pos.</th><th>Robot / Institución</th><template v-if="!tab"><th>PJ</th><th>PG</th><th>PP</th><th>Dif.</th><th>Pts</th></template></tr></thead>
<tbody><tr v-for="r in filtered" :key="r.id" @click="detail(r.id)">
<td v-if="!tab"><Medal v-if="r.rank<=3" :style="{color:['#ffcd44','#c4d1e3','#ee935e'][r.rank-1]}"/>{{r.rank}}</td>
<td><button><i :class="'color'+r.id%4"><component :is="icons[r.id%8]"/></i><span>{{r.name}}<small>{{r.school}}</small></span></button></td>
<template v-if="!tab"><td>{{r.played}}</td><td>{{r.wins}}</td><td>{{r.lost}}</td><td>{{r.delta>0?'+':''}}{{r.delta}}</td><td>{{r.points}}</td></template></tr></tbody></table>
<p v-if="!filtered.length">Sin coincidencias.</p>
<p v-if="!tab">PJ jugados · PG ganados · PP perdidos · Dif. de puntos de combate · 3 pts por victoria</p></div>
<div v-else-if="tab===1" class="tree scroll">
<div v-for="(round,k) in ['Semifinales','Final']" :key="round"><b>{{round}}</b>
<article v-for="pair in (k?[[null,null]]:[[0,3],[1,2]])" :key="String(pair)">
<div v-for="(n,j) in pair" :key="j">{{n===null?'Ganador SF '+(j+1):rows[n]?.name}}</div></article></div></div>
<div v-else><article v-for="(m,i) in matches" :key="i"><small>Dohyo {{m.arena}} · {{m.state}}</small><div class="score"><button @click="detail(m.a)">{{teams[m.a][0]}}</button><b>{{m.x}} : {{m.y}}</b><button @click="detail(m.b)">{{teams[m.b][0]}}</button></div></article></div>
<p v-if="tab===1">Proyección provisional con los cuatro primeros de la clasificación.</p>
</section>
<aside class="panel"><div class="title flex"><Radio/><h2>En vivo</h2><small>{{live.length}} combates</small></div>
<article v-for="m in live" :key="m.arena"><div class="arena">DOHYO 0{{m.arena}} <span>● EN VIVO</span></div>
<button v-for="id in [m.a,m.b]" :key="id" class="fighter" @click="detail(id)"><i :class="'color'+id%4"><component :is="icons[id%8]"/></i>{{teams[id][0]}}<b>{{id===m.a?m.x:m.y}}</b></button></article>
<button class="all" @click="tab=2">Ver todos los combates →</button></aside>
</div>
<dialog ref="dialog"><button aria-label="Cerrar" @click="dialog?.close()"><X/></button><h2>{{teams[selected]?.[0]}}</h2><small>{{teams[selected]?.[1]}}</small>
<article v-for="(m,i) in matches.filter(m=>[m.a,m.b].includes(selected))" :key="i">{{teams[m.a][0]}} {{m.x}} – {{m.y}} {{teams[m.b][0]}} · {{m.state}}</article></dialog>
</template></main></div>
</template>
