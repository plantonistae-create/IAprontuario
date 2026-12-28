"""Processo local de uma única solicitação, iniciado pelo servidor Node."""
import contextlib
import hashlib
import importlib.metadata
import json
import os
import sys

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_DATASETS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"


def main():
    modelo = sys.argv[1]
    pedido = json.load(sys.stdin)
    if not os.path.isdir(modelo):
        raise RuntimeError("Pasta do modelo local ausente")
    # Somente o JSON final vai para stdout. A biblioteca pode imprimir ao carregar.
    with contextlib.redirect_stdout(sys.stderr):
        import mlx_lm
        from mlx_lm.sample_utils import make_sampler

        m, tok = mlx_lm.load(modelo)
        sampler = make_sampler(temp=0.7, top_p=0.9)
        casos = []
        for i in range(pedido["quantidade"]):
            if "roteiros" in pedido:
                mensagem = pedido["instrucao"] + "\nBlocos da consulta fictícia: " + json.dumps(pedido["roteiros"][i], ensure_ascii=False)
            else:
                mensagem = (
                    pedido["instrucao"]
                    + "\nLição (texto do médico): "
                    + json.dumps(pedido["licao"], ensure_ascii=False)
                    + f"\nVariação {i + 1} de {pedido['quantidade']}."
                )
            chat = tok.apply_chat_template(
                [{"role": "user", "content": mensagem}],
                tokenize=True,
                add_generation_prompt=True,
                enable_thinking=False,
            )
            texto = mlx_lm.generate(m, tok, prompt=chat, max_tokens=1800, sampler=sampler, verbose=False)
            inicio, fim = texto.find("{"), texto.rfind("}")
            try:
                resposta = json.loads(texto[inicio:fim + 1])
                if "roteiros" in pedido and (not isinstance(resposta, dict)
                        or set(resposta) != {"blocos"} or not isinstance(resposta["blocos"], list)):
                    resposta = None
                casos.append(resposta)
            except json.JSONDecodeError:
                casos.append(None)  # o servidor recusa e conta; os outros casos seguem
    with open(os.path.join(modelo, "config.json"), "rb") as f:
        config_sha = hashlib.sha256(f.read()).hexdigest()
    print(json.dumps({
        "casos": casos,
        "versao": "Qwen3-8B-4bit",
        "mlx_lm": importlib.metadata.version("mlx-lm"),
        "config_sha256": config_sha,
    }, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        main()
    except json.JSONDecodeError:
        print("O modelo não devolveu JSON válido.", file=sys.stderr)
        sys.exit(2)
    except Exception:
        # Não imprimir a lição nem fragmentos da resposta em rastreamentos.
        print("Não foi possível usar o modelo local. Confira o modelo e o ambiente mlx_lm.", file=sys.stderr)
        sys.exit(1)
