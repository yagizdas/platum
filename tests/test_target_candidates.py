import json
import subprocess
from pathlib import Path

import pytest

from bulk_experiment import build_experiment
from campuses import campus_config
from combination_e import build_e_experiment
from combination_f import build_f_experiment
from common import read_json, write_json
from recommendations import POLICY
from rescore_cached import rescore
from target_candidates import build_candidates

ROOT=Path(__file__).parents[1]

@pytest.mark.parametrize('campus',['arcisstr','garching'])
@pytest.mark.parametrize('day',['fixture','2026-12-03'])
def test_browser_unrestricted_ranking_matches_fixed_python_policy(config,fixture_menu,tmp_path,campus,day):
    menu,cache=fixture_menu;cfg=campus_config(config,campus)
    if day!='fixture':
        source=ROOT/'data' if campus=='arcisstr' else ROOT/'data/campuses/garching'
        menu=read_json(source/'menus'/f'{day}.json');cache=read_json(ROOT/'data/dish_cache.json')
    menu={**menu,'campus':campus}
    catalog=build_candidates(menu,cache,cfg);file=tmp_path/'candidates.json';file.write_text(json.dumps(catalog))
    script="""const t=require(process.argv[1]),c=t.validate(require(process.argv[2])),out={};for(const g of t.GOALS)for(const p of t.PROFILES){out[g+'_'+p]=t.query(c,{goal:g,profile:p}).plates.map(p=>({items:p.items.map(i=>[i.id,i.count]),total:p.total}));}console.log(JSON.stringify(out));"""
    actual=json.loads(subprocess.check_output(['node','-e',script,str(ROOT/'assets/meal-targets.js'),str(file)]))
    e,_=build_e_experiment(build_experiment(menu,cache,cfg,goals=('bulk',),top_k=100))
    g,_=build_e_experiment(build_f_experiment(menu,cache,cfg,top_k=100),candidate_prefix='g',picked_by='goal_fit_mmr_v2')
    for key,plates in actual.items():
        goal=key.split('_')[0];expected=(e if goal=='bulk' else g)['balances'][POLICY[goal]['balance']]['variants'][key]['plates']
        assert [p['items'] for p in plates]==[[[i['id'],i['count']] for i in p['items']] for p in expected],key
        for a,b in zip(plates,expected):
            for metric,value in a['total'].items():assert value==pytest.approx(b['total'][metric],abs=.001),metric


def test_catalog_preserves_smaller_portions_and_only_eligible_rows(config,fixture_menu):
    menu,cache=fixture_menu;c=build_candidates(menu,cache,config)
    assert c['candidates'] and c['columns'][0]=='portions'
    groups={}
    for r in c['candidates']:
        ids=tuple(sorted(c['portions'][i]['id'] for i in r[0]));groups.setdefault(ids,set()).add(r[1])
        assert len(r[0])<=4 and r[7]<=900 and any(s is not None for s in r[8:11])
        assert r[1]==sum(c['portions'][i]['price_cents'] for i in r[0])
    assert any(len(prices)>1 for prices in groups.values())
    missing=build_candidates(menu,{},config)
    assert not missing['candidates'] and missing['state']=='unavailable'


def test_rescore_writes_lazy_catalog_with_matching_identity(config,fixture_menu,tmp_path):
    menu,cache=fixture_menu;day=menu['date']
    write_json(tmp_path/'data/week.json',{'week_start':day,'days':[{'date':day}]})
    write_json(tmp_path/'data/menus'/f'{day}.json',menu);write_json(tmp_path/'data/dish_cache.json',cache)
    rescore(tmp_path)
    p=read_json(tmp_path/'data/days'/f'{day}.json');c=read_json(tmp_path/'data/days'/f'{day}.targets.json')
    assert p['targets']['dataset_id']==c['dataset_id']
    assert p['date']==c['date'] and p['campus']==c['campus']
    assert c['policy']=={'bulk':.5,'cut':.8,'budget':.8}
