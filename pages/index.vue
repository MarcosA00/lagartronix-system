<script setup lang="ts">
import {
  Trophy,
  GitFork,
  Swords,
  Users,
  Maximize,
  Minimize,
  MapPin,
  Search,
  Bot,
  ChevronDown,
  Radio,
  X,
  Medal,
  Cpu,
  Zap,
  Shield,
  Ghost,
  Flame,
  Hexagon,
  Skull,
} from "lucide-vue-next";
import type { calculate } from "../lib/engine";
type Category = ReturnType<typeof calculate> & {
  id: number;
  name: string;
  event: string;
  active: boolean;
  advanced: boolean;
};
const data = ref<Category[]>([]);
const offline = ref(false);
const index = ref(0),
  tab = ref(0),
  query = ref(""),
  projected = ref(false);
const dialog = ref<HTMLDialogElement>(),
  selected = ref(0);
const tabs = ["Clasificación", "Llaves", "Combates", "Participantes"];
const icons = [Zap, Skull, Shield, Flame, Ghost, Cpu, Hexagon, Bot];
let loading = false;
let timer: number,
  revision = "";
async function refresh() {
  if (loading) return;
  loading = true;
  try {
    const response = await fetch("/api/snapshot", {
      cache: "no-cache",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Error();
    const raw = await response.text();
    if (raw !== revision) {
      const next: Category[] = JSON.parse(raw).categories;
      if (
        !Array.isArray(next) ||
        next.some((c) => !c.teams?.length || !Array.isArray(c.matches))
      )
        throw Error();
      const current = data.value[index.value]?.id;
      index.value = Math.max(
        0,
        next.findIndex((c) => c.id === current),
      );
      data.value = next;
      revision = raw;
    }
    offline.value = false;
  } catch {
    offline.value = true;
  } finally {
    loading = false;
  }
}
onMounted(() => {
  refresh();
  timer = window.setInterval(refresh, 15000);
});
onUnmounted(() => clearInterval(timer));
const category = computed(() => data.value[index.value]);
const matches = computed(() => category.value?.matches || []);
const teams = computed(() => category.value?.teams || []);
const live = computed(() => matches.value.filter((m) => m.state === "En vivo"));
const rows = computed(() => category.value?.rows || []);
const filtered = computed(() =>
  rows.value.filter((r) =>
    (r.name + " " + r.school)
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
);
function detail(id: number) {
  if (id < 0) return;
  selected.value = id;
  dialog.value?.showModal();
}
watch([tab, index], () => {
  query.value = "";
  dialog.value?.close();
});
</script>
<template>
  <div :class="{ projected }">
    <header>
      <div class="wrap flex">
        <div class="brand"><img src="/club.jpeg" alt="Club de robótica" /></div>
        <strong>CRITLA</strong><span class="sub">Sistema de clasificación</span>
        <NuxtLink to="/admin" style="color: var(--cyan); margin-left: auto"
          >Juez</NuxtLink
        ><button class="outline" @click="projected = !projected">
          <component :is="projected ? Minimize : Maximize" />{{
            projected ? "Salir" : "Proyección"
          }}
        </button>
        <div class="logos">
          <img src="/tec.png" alt="TecNM" /><img
            src="/itt.webp"
            alt="Instituto Tecnológico de Tlalnepantla"
          />
        </div>
      </div>
    </header>
    <main class="wrap">
      <section class="hero">
        <div class="art"></div>
        <div class="intro">
          <div class="eyebrow">TORNEO DE MINISUMO</div>
          <h1>{{ category?.event || "LAGARTRONIX 2027" }}</h1>
          <div class="meta flex">
            <MapPin /> TecNM · Campus Tlalnepantla
            <span>{{
              category
                ? category.active
                  ? "En curso"
                  : "Finalizado"
                : "Sin publicar"
            }}</span>
          </div>
        </div>
      </section>
      <p v-if="offline" role="alert">
        Sin conexión con los resultados. Se reintentará en 15 segundos.
      </p>
      <p v-if="!category && !offline">Aún no hay categorías publicadas.</p>
      <template v-if="category">
        <nav class="flex">
          <button
            v-for="(t, i) in tabs"
            :key="t"
            :aria-pressed="tab === i"
            @click="tab = i"
          >
            <component :is="[Trophy, GitFork, Swords, Users][i]" />{{ t }}
          </button>
          <label
            ><Bot /><select
              style="max-width: 230px"
              v-model="index"
              aria-label="Categoría"
            >
              <option v-for="(cat, i) in data" :key="cat.name" :value="i">
                {{ cat.event }} · {{ cat.name }}
              </option></select
            ><ChevronDown
          /></label>
        </nav>
        <div class="grid">
          <section class="panel">
            <div class="title flex">
              <h2>{{ tab === 0 ? "Clasificación general" : tabs[tab] }}</h2>
              <label v-if="tab === 0 || tab === 3"
                ><Search /><input
                  v-model="query"
                  placeholder="Buscar robot..."
                  aria-label="Buscar robot o institución"
                  type="search"
              /></label>
            </div>
            <div v-if="tab === 0 || tab === 3" class="scroll">
              <table>
                <thead>
                  <tr>
                    <th v-if="!tab">Pos.</th>
                    <th>Robot / Institución</th>
                    <template v-if="!tab"
                      ><th>PJ</th>
                      <th>PG</th>
                      <th>PP</th>
                      <th>Dif.</th>
                      <th>Pts</th></template
                    >
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in filtered" :key="r.id" @click="detail(r.id)">
                    <td v-if="!tab">
                      <Medal
                        v-if="r.rank <= 3"
                        :style="{
                          color: ['#ffcd44', '#c4d1e3', '#ee935e'][r.rank - 1],
                        }"
                      />{{ r.rank }}
                    </td>
                    <td>
                      <button>
                        <i :class="'color' + (r.id % 4)"
                          ><component :is="icons[r.id % 8]" /></i
                        ><span
                          >{{
                            r.group && !category.advanced
                              ? "G" + r.group + " · "
                              : ""
                          }}{{ r.name }}<small>{{ r.school }}</small></span
                        >
                      </button>
                    </td>
                    <template v-if="!tab"
                      ><td>{{ r.played }}</td>
                      <td>{{ r.wins }}</td>
                      <td>{{ r.lost }}</td>
                      <td>{{ r.delta > 0 ? "+" : "" }}{{ r.delta }}</td>
                      <td>{{ r.points }}</td></template
                    >
                  </tr>
                </tbody>
              </table>
              <p v-if="!filtered.length">Sin coincidencias.</p>
              <p v-if="!tab">
                PJ jugados · PG ganados · PP perdidos · Dif. de puntos de
                combate · {{ category.rules.win }} pts por victoria ·
                {{ category.rules.format }} · Desempate de liga por
                {{ category.rules.tie }}
              </p>
            </div>
            <div v-else-if="tab === 1" class="tree scroll">
              <div
                v-for="round in [...new Set(matches.map((m) => m.round))]"
                :key="round"
              >
                <b>{{ round }}</b>
                <article
                  v-for="m in matches.filter((g) => g.round === round)"
                  :key="m.number"
                >
                  <small>#{{ m.number }} · {{ m.state }}</small>
                  <div>{{ teams[m.a]?.[0] || "Por definir" }} {{ m.x }}</div>
                  <div>{{ teams[m.b]?.[0] || "Por definir" }} {{ m.y }}</div>
                </article>
              </div>
            </div>
            <div v-else>
              <article v-for="(m, i) in matches" :key="i">
                <small
                  >{{ m.round }} ·
                  {{ m.arena ? "Dohyo " + m.arena : "Sin asignar" }} ·
                  {{ m.state }}</small
                >
                <div class="score">
                  <button @click="detail(m.a)">
                    {{ teams[m.a]?.[0] || "Por definir" }}</button><b
                    >{{ m.x ?? "–" }} : {{ m.y ?? "–" }}</b
                  ><button @click="detail(m.b)">
                    {{ teams[m.b]?.[0] || "Por definir" }}
                  </button>
                </div>
              </article>
            </div>
            <p v-if="tab === 1">
              {{
                category.champion >= 0
                  ? "Campeón · " + teams[category.champion][0]
                  : "Cruces oficiales"
              }}
            </p>
          </section>
          <aside class="panel">
            <div class="title flex">
              <Radio />
              <h2>En vivo</h2>
              <small>{{ live.length }} combates</small>
            </div>
            <article v-for="m in live" :key="m.arena">
              <div class="arena">
                DOHYO 0{{ m.arena }} <span>● EN VIVO</span>
              </div>
              <button
                v-for="id in [m.a, m.b]"
                :key="id"
                class="fighter"
                @click="detail(id)"
              >
                <i :class="'color' + (id % 4)"
                  ><component :is="icons[id % 8]" /></i
                >{{ teams[id][0] }}<b>{{ (id === m.a ? m.x : m.y) ?? "–" }}</b>
              </button>
            </article>
            <button class="all" @click="tab = 2">
              Ver todos los combates →
            </button>
          </aside>
        </div>
        <dialog ref="dialog">
          <button aria-label="Cerrar" @click="dialog?.close()"><X /></button>
          <h2>{{ teams[selected]?.[0] }}</h2>
          <small>{{ teams[selected]?.[1] }}</small>
          <article
            v-for="(m, i) in matches.filter((m) =>
              [m.a, m.b].includes(selected),
            )"
            :key="i"
          >
            {{ teams[m.a]?.[0] || "Por definir" }} {{ m.x }} – {{ m.y }}
            {{ teams[m.b]?.[0] || "Por definir" }} · {{ m.state }}
          </article>
        </dialog>
      </template>
    </main>
  </div>
</template>
