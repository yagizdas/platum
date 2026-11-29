"""Compact, complete portion candidates for the staging browser target search."""
import hashlib
import json

from bulk_experiment import MAX_PORTION_COMBINATIONS, exhaustive_candidates, non_soup_weight_g, search_space
from common import normalize
from diet_filters import allows
from goal_fit import predict
from pair import food
from pick import plate, plate_result, portion_options
from scoring import score_plate

PROFILES = ('all', 'vegan', 'vegetarian', 'no_pork', 'no_beef', 'no_pork_beef')
# Each row: portion indices, cents, kcal*100, protein*100, fat*100,
# carbs*100, total grams, non-soup grams, Bulk/Cut/Budget scores, diet mask.
COLUMNS = ['portions','price_cents','kcal_100','protein_100','fat_100','carbs_100',
           'weight_g','non_soup_weight_g','bulk_score','cut_score','budget_score','profile_mask']


def build_candidates(menu, cache, config):
    missing = [d['name'] for d in menu['dishes'] if normalize(d['name']) not in cache]
    foods = [food(d,cache) for d in menu['dishes']] if menu['state']=='open' and not missing else []
    options = [portion_options(i,i,config,paired=True) for i in foods]
    too_large = search_space(options)['portion_combinations'] > MAX_PORTION_COMBINATIONS
    raw_options = [i for group in options for i in group]
    indices = {id(i):n for n,i in enumerate(raw_options)}
    portions = []
    for item in raw_options:
        result = plate_result(plate([item]))['items'][0]
        result.update(fat_g=round(item['fat'],2),carbs_g=round(item['carbs'],2))
        portions.append(result)
    rows = []
    for p in ([] if too_large else exhaustive_candidates(options,config)):
        non_soup = non_soup_weight_g(p)
        if non_soup > 900:continue
        minimums=config.get('plate_minimums',{}).get('bulk',{})
        maximums=config.get('plate_maximums',{}).get('bulk',{})
        bulk = score_plate(p,'bulk',config)['total'] if all(p[k]>=v for k,v in minimums.items()) and all(p[k]<=v for k,v in maximums.items()) else None
        scores = [predict(p,g) for g in ('cut','budget')]
        cut,budget = [s['total'] if s['eligible'] else None for s in scores]
        if bulk is None and cut is None and budget is None:continue
        mask = 1
        if all(i.get('is_vegan') is True for i in p['items']):mask |= 2
        for n,profile in enumerate(PROFILES[2:],2):
            if all(allows(i,profile) for i in p['items']):mask |= 1<<n
        rows.append([[indices[id(i)] for i in p['items']],p['price_cents'],
                     *[int(round(round(p[k],2)*100)) for k in ('kcal','protein','fat','carbs')],
                     p['weight_g'],non_soup,bulk,cut,budget,mask])
    result = {'schema_version':1,'date':menu['date'],'campus':menu.get('campus',config.get('campus','arcisstr')),
              'state':'ready' if rows else 'unavailable','columns':COLUMNS,'profiles':list(PROFILES),
              'policy':{'bulk':.5,'cut':.8,'budget':.8},'portions':portions,'candidates':rows,
              'message':'The menu is too large for target search.' if too_large else
                        'Target search is waiting for nutrition estimates.' if missing else
                        'No lunch combinations are available for this menu.' if not rows else ''}
    result['dataset_id']=hashlib.sha256(json.dumps(result,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()[:20]
    return result
