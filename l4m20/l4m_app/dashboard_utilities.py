
import json

from . import utilities as U
from .libs import *
from .models import *


def get_all_main_league_data(day=1, _competition=None):

    if _competition is None:
        return None

    all_campionato_series = U.get_all_series(competitionid=_competition.id)
    all_main_league_rankings = []

    for s in all_campionato_series:
        _ranking = U.get_last_available_ranking(_competition.id, s.id)
        if(_ranking is None):
            all_main_league_rankings.append({ 'series_id' : s.id, 'lines' : [None,None,None,None,None,None,None,None,None,None] })
            continue

        json_l = json.loads(_ranking[0].RankingLine)
        lines = []
        for l in json_l:
            line = []
            for k,v in l.items():
                line.append(team.Team.objects.get(pk=k).Name.upper())
                for _v in v.values():
                    line.append(float(_v)) 
            lines.append(line)

        all_main_league_rankings.append({ 'series_id' : s.id, 'lines' : lines })

    return all_main_league_rankings

def get_other_leagues_data(my_series=None, main_league_series=None):
    
    if my_series is None:
        return None

    if main_league_series is None:
        return None

    other_leagues_data = []

    my_series = [s for s in my_series if s.id not in [mls.id for mls in main_league_series]]

    for s in my_series:
        c = U.get_competition_by_series(s.id)
        if c is None:
            continue

        if not s.IsGirone: #TEMPORARY: only girone series are supported for now
            continue

        data = get_league_data(competition_id=c.id, series_id=s.id)
        other_leagues_data.append({'competition_name' : c.Name, 
                                   'competition_id' : c.id, 
                                   'series_id' : s.id, 
                                   'series_name' : s.Name, 
                                   'lines' : data })

    return other_leagues_data

def get_league_data(competition_id, series_id, day=1):

    _competition = competition.Competition.objects.get(pk=competition_id)

    if _competition is None:
        return None

    if series_id is None:
       return None

    _ranking = U.get_last_available_ranking(_competition.id, series_id)

    if(_ranking is None):
        return json.dumps({ 'lines' : [None,None,None,None,None,None,None,None,None,None] })

    json_l = json.loads(_ranking[0].RankingLine)
    lines = []
    for l in json_l:
        line = []
        for k,v in l.items():
            line.append(team.Team.objects.get(pk=k).Name.upper())
            for _v in v.values():
                line.append(float(_v)) 
        lines.append(line)

    return lines

def get_reminders(teamid, active_series, day=1):

    if teamid is None:
        return None

    if len(active_series) == 0:
        return None

    reminders = {}

    for s in active_series:
        # l = lineup.Lineup.objects.filter(Team_id=teamid, Series_id=s.id, Day=day).first()
        last_l=U.get_last_lineup(teamid=teamid, day=day, comp_id=s.Competition_id)
        if len(last_l) > 0:
            l = last_l[0]
        else:
            l = None
        
        is_et_penalties = U.get_overtime_penalties(competitionid=s.Competition_id, day=day)
        et_missing = False
        penalties_missing = False
        if is_et_penalties and l is not None:
            j = json.loads(U.cleanJSON(l.Line))
            et_missing = not j.get('ot')
            penalties_missing = not j.get('penalties')

        reminders[U.get_competition_by_series(s.id).Name] = {'lup_missing': l is None, 
                                                             'et_missing': et_missing, 
                                                             'penalties_missing': penalties_missing}

    return reminders