<script setup lang="ts">
import {
  LockKeyhole,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
} from "lucide-vue-next";
import type { Rules, calculate } from "../lib/engine";
type Category = ReturnType<typeof calculate> & {
  eventId: number;
  id: number;
  name: string;
  started: boolean;
  advanced: boolean;
};
type Panel = {
  version: number;
  published: number;
  events: { name: string; id: number; arenas: number; active: boolean }[];
  categories: Category[];
  audit: {
    version: number;
    action: string;
    createdAt: string;
    payload: unknown;
  }[];
};
const state = ref<Panel>(),
  eid = ref(0),
  cid = ref(0),
  password = ref(""),
  error = ref(""),
  busy = ref(false);
const eventName = ref(""),
  arenas = ref(2),
  categoryName = ref(""),
  csv = ref(""),
  arena = ref(1);
const number = ref(0),
  x = ref(0),
  y = ref(0),
  reason = ref("");
const rules = reactive<Rules>({
  format: "Directa",
  target: 2,
  win: 3,
  loss: 0,
  draw: 1,
  allowDraw: false,
  tie: "Diferencia",
  groups: 2,
  qualify: 2,
  legs: 1,
  third: false,
  reset: true,
});
const current = computed(() =>
  state.value?.events.find((e) => e.id === eid.value),
);
const categories = computed(
  () => state.value?.categories.filter((c) => c.eventId === eid.value) || [],
);
const cat = computed(() => categories.value.find((c) => c.id === cid.value));
const game = computed(() =>
  cat.value?.matches.find((m) => m.number === number.value),
);
const active = computed(() =>
  categories.value.flatMap((c) =>
    c.matches.filter((m) => m.state === "En vivo").map((m) => ({ c, m })),
  ),
);
const robot = (id: number) => cat.value?.teams[id]?.[0] || "Por definir";
watch(cid, () => {
  number.value = 0;
  loadRoster();
});
function loadRoster() {
  csv.value =
    cat.value?.teams
      .map((row) =>
        row.map((s) => '"' + s.replaceAll('"', '""') + '"').join(","),
      )
      .join("\n") || "";
}
function chooseEvent() {
  cid.value = categories.value[0]?.id || 0;
  arena.value = 1;
}
async function run(action: string, args: Record<string, unknown> = {}) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const result = await $fetch<Panel>("/api/admin", {
      method: "POST",
      headers: { "x-critla": "1" },
      body: {
        action,
        id: cid.value,
        version: state.value?.version,
        requestId: crypto.randomUUID(),
        ...args,
      },
    });
    if (action === "logout") {
      state.value = undefined;
      csv.value = "";
      cid.value = 0;
      return;
    }
    state.value = result;
    if (action === "event" || !current.value) {
      eid.value = result.events[0]?.id || 0;
      chooseEvent();
      eventName.value = "";
    }
    if (action === "category") {
      cid.value = categories.value.at(-1)!.id;
      categoryName.value = "";
    }
    if (action === "read" || action === "players") loadRoster();
    if (action === "fight" || action === "score" || action === "read")
      number.value = 0;
  } catch (e: any) {
    if (e.status === 401) state.value = undefined;
    if (action !== "read" || e.status !== 401)
      error.value =
        e.data?.message || "Error de conexión. Actualiza antes de reintentar.";
  } finally {
    busy.value = false;
    password.value = "";
  }
}
function resolveTie() {
  const order = prompt(
    "Ordena los números de siembra de mayor a menor prioridad, separados por comas. Solo se aplica a empates.",
    cat.value!.rows.map((r) => r.id + 1).join(","),
  );
  if (!order) return;
  const reason = prompt("Motivo del desempate");
  if (reason)
    run("resolve", {
      priority: order.split(",").map((n) => Number(n) - 1),
      reason,
    });
}
function confirmClose() {
  if (confirm("¿Cerrar el evento y bloquear correcciones?"))
    run("close", { id: eid.value });
}
function start() {
  if (
    confirm(
      "¿Publicar la lista guardada y cerrar inscripciones? Los cambios sin guardar no se incluirán.",
    )
  )
    run("start");
}
function advance() {
  if (confirm("¿Cerrar la clasificación de grupos e iniciar eliminatorias?"))
    run("advance");
}
onMounted(() => run("read"));
async function file(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  try {
    if (f.size > 1000000) throw Error("Máximo 1 MB");
    if (f.name.endsWith(".xlsx")) {
      const { Workbook } = await import("exceljs");
      const book = new Workbook();
      await book.xlsx.load(await f.arrayBuffer());
      const rows: string[][] = [];
      book.worksheets[0].eachRow((r) => {
        const values = [r.getCell(1).value, r.getCell(2).value];
        if (values.some((v) => typeof v !== "string"))
          throw Error("Solo se admite texto en las dos columnas");
        rows.push(values as string[]);
      });
      csv.value = (await import("papaparse")).default.unparse(rows);
    } else csv.value = await f.text();
  } catch (e: any) {
    error.value = e.message;
  }
}
async function saveRoster() {
  const papa = (await import("papaparse")).default;
  const result = papa.parse<string[]>(csv.value, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
  });
  if (result.errors.length) {
    error.value = "CSV inválido. Usa robot,institución";
    return;
  }
  const seen = new Set<string>();
  const players = [];
  for (const [i, row] of result.data.entries()) {
    const [name, school] = row.map((v) => v.trim());
    if (!name || !school || row.length !== 2 || seen.has(name.toLowerCase())) {
      error.value = "Fila incompleta, duplicada o inválida · " + (i + 1);
      return;
    }
    seen.add(name.toLowerCase());
    players.push({ name, school });
  }
  if (
    confirm(
      "¿Reemplazar la lista por estos " +
        players.length +
        " robots en el orden indicado?",
    )
  )
    await run("players", { players });
}
const editor = ref<HTMLFormElement>();
function select(n: number) {
  nextTick(() => editor.value?.scrollIntoView({ block: "center" }));
  number.value = n;
  x.value = game.value?.x ?? 0;
  y.value = game.value?.y ?? 0;
  reason.value = "";
}
function score() {
  const m = game.value!;
  if (
    confirm(
      robot(m.a) +
        " " +
        x.value +
        " – " +
        y.value +
        " " +
        robot(m.b) +
        "\n¿Confirmar el resultado oficial?",
    )
  )
    run("score", {
      number: m.number,
      x: x.value,
      y: y.value,
      reason: reason.value,
    });
}
</script>
<template>
  <div class="admin">
    <header>
      <div class="wrap flex">
        <ShieldCheck /><strong>CRITLA</strong
        ><NuxtLink to="/">Vista pública</NuxtLink>
        <button v-if="state" class="outline" @click="run('read')">
          <RefreshCw /> Actualizar
        </button>
        <button v-if="state" aria-label="Salir" @click="run('logout')">
          <LogOut />
        </button>
      </div>
    </header>
    <main class="wrap">
      <div v-if="error" class="warn" role="alert">{{ error }}</div>
      <form
        v-if="!state"
        class="panel login"
        @submit.prevent="run('login', { password })"
      >
        <div class="eyebrow">ACCESO RESTRINGIDO</div>
        <h2>Panel del juez</h2>
        <label
          >Clave de superadministrador<input
            required
            v-model="password"
            type="password"
            autocomplete="current-password"
        /></label>
        <button class="primary" :disabled="busy"><LockKeyhole />Entrar</button>
      </form>
      <template v-else>
        <div class="flex heading">
          <h2>Mesa de control</h2>
          <small>MySQL · revisión {{ state.version }}</small>
          <button
            v-if="state.published !== state.version"
            class="warn"
            @click="run('publish')"
          >
            Publicación pendiente · Reintentar</button
          ><span v-else>● Publicado</span>
        </div>
        <div class="desk">
          <section>
            <div class="panel">
              <h2>Competencia</h2>
              <label v-if="state.events.length"
                >Evento<select v-model="eid" @change="chooseEvent">
                  <option v-for="e in state.events" :value="e.id">
                    {{ e.name }}
                  </option>
                </select></label
              >
              <details :open="!state.events.length">
                <summary>Crear evento</summary>
                <form
                  @submit.prevent="run('event', { name: eventName, arenas })"
                >
                  <label
                    >Nombre<input
                      v-model="eventName"
                      required
                      placeholder="Lagartronix 2027"
                  /></label>
                  <label
                    >Dohyos<input
                      v-model.number="arenas"
                      type="number"
                      min="1"
                      max="100"
                      required
                  /></label>
                  <button class="primary">Crear evento</button>
                </form>
              </details>
              <label v-if="categories.length"
                >Categoría<select v-model="cid">
                  <option v-for="c in categories" :value="c.id">
                    {{ c.name }}
                  </option>
                </select></label
              >
              <details v-if="current?.active" :open="!categories.length">
                <summary>Nueva categoría</summary>
                <form
                  @submit.prevent="
                    run('category', { eventId: eid, name: categoryName, rules })
                  "
                >
                  <label
                    >Nombre<input
                      v-model="categoryName"
                      required
                      placeholder="Minisumo autónomo"
                  /></label>
                  <label
                    >Formato<select v-model="rules.format">
                      <option
                        v-for="f in [
                          'Directa',
                          'Doble',
                          'Liga',
                          'Grupos',
                          'Grupos + directa',
                          'Grupos + doble',
                        ]"
                      >
                        {{ f }}
                      </option>
                    </select></label
                  >
                  <label
                    >Victorias necesarias · 0 para puntos libres<input
                      type="number"
                      min="0"
                      required
                      v-model.number="rules.target"
                      @input="rules.allowDraw = false"
                  /></label>
                  <label v-if="!rules.target"
                    ><input type="checkbox" v-model="rules.allowDraw" /> Empates
                    en liga o grupos</label
                  >
                  <div class="flex">
                    <label
                      >Victoria<input
                        type="number"
                        v-model.number="rules.win" /></label
                    ><label
                      >Derrota<input
                        type="number"
                        v-model.number="rules.loss" /></label
                    ><label
                      >Empate<input type="number" v-model.number="rules.draw"
                    /></label>
                  </div>
                  <label
                    >Desempate de liga<select v-model="rules.tie">
                      <option>Diferencia</option>
                      <option>Victorias</option>
                      <option>A favor</option>
                    </select></label
                  >
                  <label v-if="rules.format.startsWith('Grupos')"
                    >Grupos<input
                      type="number"
                      min="1"
                      v-model.number="rules.groups"
                  /></label>
                  <label v-if="rules.format.includes('+')"
                    >Avanzan por grupo<input
                      type="number"
                      min="1"
                      v-model.number="rules.qualify"
                  /></label>
                  <label
                    v-if="
                      rules.format === 'Liga' ||
                      rules.format.startsWith('Grupos')
                    "
                    >Vueltas<input
                      type="number"
                      min="1"
                      max="10"
                      v-model.number="rules.legs"
                  /></label>
                  <label v-if="rules.format.toLowerCase().endsWith('directa')"
                    ><input type="checkbox" v-model="rules.third" /> Tercer
                    puesto</label
                  >
                  <label v-if="rules.format.toLowerCase().endsWith('doble')"
                    ><input type="checkbox" v-model="rules.reset" /> Reinicio de
                    gran final</label
                  >
                  <small
                    >Confirma las reglas antes de crear. Quedarán
                    bloqueadas.</small
                  ><button class="primary">Crear categoría</button>
                </form>
              </details>
              <button
                v-if="
                  current?.active &&
                  categories.length &&
                  categories.every((c) => c.complete)
                "
                @click="confirmClose"
              >
                Cerrar evento
              </button>
              <small v-if="current && !current.active">Evento cerrado</small>
            </div>
            <div class="panel">
              <h2>Auditoría</h2>
              <details v-for="a in state.audit" :key="a.version">
                <summary>
                  #{{ a.version }} · {{ a.action }} ·
                  {{ new Date(a.createdAt).toLocaleString() }}
                </summary>
                <pre>{{ a.payload }}</pre>
              </details>
            </div>
          </section>
          <section>
            <div v-if="current" class="panel">
              <h2>
                <Radio /> Dohyos · {{ active.length }} / {{ current.arenas }}
              </h2>
              <button
                class="line"
                v-for="{ c, m } in active"
                @click="
                  cid = c.id;
                  $nextTick(() => select(m.number));
                "
              >
                Dohyo {{ m.arena }} · {{ c.name }} · {{ c.teams[m.a][0] }} vs
                {{ c.teams[m.b][0] }}
              </button>
              <small v-if="!active.length">Todos disponibles</small>
            </div>
            <div v-if="cat" class="panel">
              <div class="eyebrow">
                {{ cat.rules.format }} · {{ cat.teams.length }} ROBOTS
              </div>
              <h2>{{ cat.name }}</h2>
              <details>
                <summary>Reglas guardadas</summary>
                <pre>{{ cat.rules }}</pre>
              </details>
              <template v-if="!cat.started">
                <label
                  >Importar CSV o XLSX · primera hoja, sin encabezado<input
                    type="file"
                    accept=".csv,.xlsx"
                    @change="file"
                /></label>
                <label
                  >Un robot e institución por fila, en orden de siembra<textarea
                    rows="9"
                    placeholder="Volt-X,TecNM&#10;Raptor,IPN"
                    v-model="csv"
                  ></textarea>
                </label>
                <button class="outline" @click="saveRoster">
                  Validar y guardar lista
                </button>
                <button v-if="cat.teams.length" class="primary" @click="start">
                  Iniciar y publicar lista guardada
                </button>
              </template>
              <template v-else>
                <h2 v-if="cat.champion >= 0">
                  Campeón · {{ robot(cat.champion) }}
                </h2>
                <details open v-if="cat.tied">
                  <summary>Desempate pendiente</summary>
                  <p v-for="r in cat.rows">
                    Grupo {{ r.group || "único" }} · puesto {{ r.rank }} ·
                    siembra {{ r.id + 1 }} · {{ r.name }} · {{ r.points }} pts
                  </p>
                  <button
                    class="outline"
                    v-if="current?.active"
                    @click="resolveTie"
                  >
                    Registrar desempate
                  </button>
                </details>
                <button v-if="cat.canAdvance" class="primary" @click="advance">
                  Aprobar eliminatorias
                </button>
                <p
                  v-if="
                    !cat.complete &&
                    !cat.canAdvance &&
                    cat.matches.every((m) => m.state === 'Finalizado')
                  "
                >
                  Hay empates sin resolver. Avance bloqueado.
                </p>
                <form
                  v-if="game && current?.active"
                  class="editor"
                  ref="editor"
                  @submit.prevent="score"
                >
                  <button type="button" @click="number = 0">Cerrar ×</button>
                  <h2>
                    #{{ game.number }} · {{ robot(game.a) }} vs
                    {{ robot(game.b) }}
                  </h2>
                  <template v-if="game.state === 'Listo'"
                    ><label
                      >Dohyo<select v-model="arena">
                        <option v-for="a in current.arenas" :value="a">
                          {{ a }}
                        </option>
                      </select></label
                    >
                    <button
                      class="primary"
                      type="button"
                      @click="run('fight', { number, arena })"
                    >
                      Iniciar combate
                    </button></template
                  >
                  <template v-else>
                    <small
                      >Dohyo {{ game.arena }} ·
                      {{
                        cat.rules.target
                          ? "Meta de victorias " + cat.rules.target
                          : "Puntos libres"
                      }}</small
                    >
                    <div class="flex">
                      <label
                        >{{ robot(game.a)
                        }}<input
                          type="number"
                          min="0"
                          required
                          v-model.number="x" /></label
                      ><label
                        >{{ robot(game.b)
                        }}<input
                          type="number"
                          min="0"
                          required
                          v-model.number="y"
                      /></label>
                    </div>
                    <label v-if="game.state === 'Finalizado'"
                      >Motivo de corrección · se recalcularán los cruces
                      pendientes<input required v-model="reason"
                    /></label>
                    <button class="primary">
                      Confirmar marcador
                    </button></template
                  >
                </form>
                <button
                  v-for="m in cat.matches"
                  :key="m.number"
                  class="line"
                  :disabled="m.state === 'Pendiente' || !current?.active"
                  @click="select(m.number)"
                >
                  <span
                    ><small>#{{ m.number }} · {{ m.round }}</small
                    >{{ robot(m.a) }} vs {{ robot(m.b) }}</span
                  >
                  <span>{{ m.x === null ? m.state : m.x + " – " + m.y }}</span>
                </button>
              </template>
            </div>
          </section>
        </div></template
      >
    </main>
  </div>
</template>
<style scoped>
.admin {
  padding-bottom: 4rem;
}
a,
.eyebrow,
summary,
.heading span,
svg {
  color: var(--cyan);
}
.heading {
  margin: 26px 0;
  flex-wrap: wrap;
}
.desk {
  display: grid;
  grid-template-columns: minmax(300px, 1fr) minmax(0, 2fr);
  gap: 18px;
}
.panel {
  padding: 22px;
  margin-bottom: 18px;
}
.login {
  max-width: 430px;
  margin: 12vh auto;
  background: linear-gradient(120deg, #162b52, #0e172b);
}
h2 {
  margin: 8px 0 14px;
  font-size: 30px;
}
label {
  display: block;
  margin: 14px 0;
  padding: 0;
  border: 0;
  color: #c3cfe4;
  background: none;
  min-width: 0;
  flex: 1;
}
input:not([type="checkbox"]),
select,
textarea {
  display: block;
  width: 100%;
  padding: 12px;
  margin-top: 7px;
  background: #080f20;
  border: 1px solid #33405c;
  color: white;
  border-radius: 7px;
  font: 14px Inter;
}
select {
  appearance: auto;
}
summary {
  cursor: pointer;
  padding: 12px 0;
}
details {
  border-top: 1px solid var(--line);
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 12px;
}
.primary {
  background: var(--green);
  color: #11200b;
  padding: 12px 18px;
  border-radius: 8px;
  margin: 14px 0;
}
.line {
  width: 100%;
  justify-content: space-between;
  text-align: left;
  padding: 14px 0;
  border-top: 1px solid var(--line);
}
.line small {
  margin-bottom: 6px;
}
.line span:last-child {
  color: var(--green);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.editor,
.warn {
  background: #192e4d;
  padding: 16px;
  border-radius: 10px;
  margin: 12px 0;
}
.editor {
  position: sticky;
  top: 8px;
}
.panel {
  overflow: visible;
}
.warn {
  color: #ffd98d;
  position: sticky;
  top: 0;
  z-index: 5;
}
.outline {
  margin: 0;
}
header button.outline {
  margin-left: auto;
}
@media (max-width: 800px) {
  .desk {
    grid-template-columns: 100%;
  }
  header strong {
    display: none;
  }
  .panel {
    padding: 15px;
  }
}
</style>
