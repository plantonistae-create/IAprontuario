"""Gera com um modelo LOCAL (mlx), sem rede. Uso: gerar.py pasta_do_modelo pedidos.jsonl saida.jsonl
O prefixo de instruções é lido uma vez e reaproveitado; cada consulta parte da mesma cópia."""
import json, sys, time, copy, os
os.environ["HF_HUB_OFFLINE"] = "1"
import mlx.core as mx, mlx_lm
from mlx_lm.models.cache import make_prompt_cache
modelo, pedidos, saida = sys.argv[1:4]
assert os.path.isdir(modelo), "modelo precisa ser uma pasta local"
linhas = [json.loads(l) for l in open(pedidos, encoding="utf-8")]
prefixo, casos = linhas[0]["prefixo"], linhas[1:]
m, tok = mlx_lm.load(modelo)
chat = lambda resto: tok.apply_chat_template([{"role": "user", "content": prefixo + resto}], tokenize=True, add_generation_prompt=True, enable_thinking=False)
todos = [list(chat(c["resto"])) for c in casos]
n = 0
while n < min(map(len, todos)) - 8 and len({t[n] for t in todos}) == 1: n += 1
base = make_prompt_cache(m); t0 = time.time()
for i in range(0, n, 512): m(mx.array(todos[0][i:min(i + 512, n)])[None], cache=base); mx.eval([c.state for c in base])
print(f"instruções: {n} tokens em {time.time()-t0:.1f}s", flush=True)
with open(saida, "w", encoding="utf-8") as f:
    for c, t in zip(casos, todos):
        t0 = time.time(); txt = mlx_lm.generate(m, tok, prompt=t[n:], max_tokens=700, prompt_cache=copy.deepcopy(base), verbose=False); s = time.time() - t0
        f.write(json.dumps({"id": c["id"], "texto": txt, "segundos": round(s, 1)}, ensure_ascii=False) + "\n"); f.flush(); print(c["id"], f"{s:.1f}s", flush=True)
print("memória máxima MB", mx.get_peak_memory() // 2**20)
