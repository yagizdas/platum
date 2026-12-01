"""Rescore the saved batch's exact dates, with no source fetches or LLM calls."""
from datetime import date
import json

from campuses import CAMPUS_IDS, campus_config, campus_data
from common import ROOT, load_config, read_json, write_json
from pick import build_week
from recommendations import apply_recommendations, EMPTY_PROPOSALS
from target_candidates import build_candidates


def rescore(root=ROOT, campus="arcisstr"):
    data = campus_data(root, campus)
    index = read_json(data / 'week.json')
    reference = date.fromisoformat(index['week_start'])
    menus = {row['date']: read_json(data / 'menus' / f"{row['date']}.json") for row in index['days']}
    config = campus_config(load_config(), campus)
    days, updated = build_week(reference, menus, read_json(root / 'data/dish_cache.json', {}), config,
                               no_llm=True, proposals_dir=data / 'proposals',
                               judge_cache_path=data / 'title_cache.json',
                               **({'proposals': EMPTY_PROPOSALS} if config.get('recommendations') else {}))
    cache = read_json(root / 'data/dish_cache.json', {})
    for day, payload in days.items():
        if config.get('recommendations') and payload.get('schema_version') == 2:
            payload = apply_recommendations(payload, menus[day], cache, config)
            catalog = build_candidates(menus[day], cache, config)
            target_file = data / 'days' / f'{day}.targets.json'
            target_file.parent.mkdir(parents=True, exist_ok=True)
            temporary = target_file.with_suffix('.json.tmp')
            temporary.write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n')
            temporary.replace(target_file)
            payload['targets'] = {'schema_version':1,'dataset_id':catalog['dataset_id']}
        write_json(data / 'days' / f'{day}.json', payload)
    write_json(data / 'week.json', updated)
    write_json(data / 'today.json', read_json(data / 'days' / f"{index['week_start']}.json"))


if __name__ == '__main__':
    for campus in CAMPUS_IDS:
        if (campus_data(ROOT, campus) / "week.json").exists():
            rescore(campus=campus)
