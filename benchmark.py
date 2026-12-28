"""Compare explicitly selected providers on a UTF-8 JSONL file. Outputs go to stdout only."""
import argparse
import asyncio
import json
import time

from translation import build, translate, NoTranslation, TranslationError


async def run(path, specs):
    with open(path, encoding="utf-8") as source:
        cases = [json.loads(line) for line in source if line.strip()]
    for spec in specs:
        name, _, model = spec.partition(":")
        translator = build(name, model)
        for case in cases:
            t = time.monotonic()
            try:
                output = await translate(translator, case["falam"])
                status = "draft"
            except NoTranslation as exc:
                status, output = "abstained", str(exc)
            except TranslationError as exc:
                status, output = "error", str(exc)
            print(json.dumps({"provider": name, "model": translator.model, "id": case["id"],
                              "expected": case["expected"], "status": status, "output": output,
                              "seconds": round(time.monotonic()-t, 2)}, ensure_ascii=False), flush=True)
            if status == "error":
                break


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cases")
    parser.add_argument("providers", nargs="+", help="provider[:model] — remote providers receive Falam text")
    args = parser.parse_args()
    asyncio.run(run(args.cases, args.providers))
