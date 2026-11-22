"""Shared presentation contract; no language-specific or provider data."""
import json
from pathlib import Path
from .generated_engine import require

REGISTRY=json.loads((Path(__file__).resolve().parents[3]/'shared/generated-website-motion.json').read_text(encoding='utf-8'))

def validate_motion(motion):
    require(isinstance(motion,dict) and set(motion)<=set(REGISTRY['base']), 'Invalid motion fields.')
    require('entrance' not in motion or motion['entrance'] in REGISTRY['entrances'], 'Choose a supported entrance effect.')
    require('easing' not in motion or motion['easing'] in REGISTRY['easings'], 'Choose a supported motion style.')
    for key,minimum,maximum in [('duration',100,2000),('delay',0,1500),('stagger',0,200)]:
        require(key not in motion or (type(motion[key]) is int and minimum<=motion[key]<=maximum), f'Invalid motion {key}.')
    for key in ['buttonHover','cardHover','imageZoom','parallax']:
        require(key not in motion or type(motion[key]) is bool,'Invalid interaction setting.')
