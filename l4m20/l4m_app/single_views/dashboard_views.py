
import json

from django.contrib.auth.mixins import LoginRequiredMixin
from django.http import HttpResponse
from django.shortcuts import render
from django.views import View

from .. import dashboard_utilities as DU
from .. import utilities as U
from ..models import *


class DashboardView(LoginRequiredMixin, View):
    #TODO: implement control on user passes test (https://docs.djangoproject.com/en/4.2/topics/auth/default/#limiting-access-to-logged-in-users-that-pass-a-test)
    template_name = 'l4m/dashboard.html'

    def get(self,request):
        current_day = U.get_current_day()
        my_team = U.get_user_team(request.user.id)
        my_series = U.get_all_my_series(teamid=my_team['id'])
        my_competitions = U.get_my_competitions(my_series=my_series)
        my_lineup_series = U.get_all_my_lineup_series_from_calendar(teamid=my_team['id'], day=current_day)
        current_season = U.get_current_season()
        day_already_started, day_time_limit = U.check_day_already_started(current_day)

        logo_path = my_team['LogoPath']

        if len(my_series) <= 0 or len (my_competitions) <= 0:
            return HttpResponse('error: no series for the team')

        main_league_competition = my_competitions.filter(Name='Campionato').first() #tolerable magic string

        if main_league_competition is None:
            return None

        main_league_series = U.get_my_series(teamid=my_team['id'], competitionid=main_league_competition.id)

        reminders = DU.get_reminders(teamid=my_team['id'], active_series=my_lineup_series, day=current_day)

        show_reminders = (reminders is not None 
                          and len(reminders) > 0
                          and any(reminders.values())
                          and not day_already_started
        )

        dashboard_data = {
            'day': current_day,
            'current_season': current_season.Name,
            'my_team' : my_team,
            'logo_path': logo_path,
            'my_series': list(my_series.values('Name','id','Competition__Name','Competition__id')),
            'main_league_series': list(main_league_series.values('Name','id','Competition__Name','Competition__id')),
            'my_main_league_series': list(U.get_my_series(teamid=my_team['id'], competitionid=main_league_competition.id).values('Name','id','Competition__Name','Competition__id')),
            'main_league_rankings':  list(DU.get_all_main_league_data(day=current_day, _competition=main_league_competition)),
            'other_leagues_rankings':  list(DU.get_other_leagues_data(my_series=my_series, main_league_series=main_league_series)),
            # 'secondary_competitions_data': DU.get_secondary_competitions_data(day=current_day), TODO
            'reminders':  reminders,
            'date_limit': day_time_limit.strftime('%d-%m-%Y alle %H:%M'),
            'show_reminders': show_reminders,
        }

        params = {
            'dashboard_data': dashboard_data,
        }
        
        return render(request, self.template_name, params)

class GetTeamSeriesByCompetitionView(View):
    def post(self, request):
        c_id = request.POST['c_id']
        t_name = request.POST['t_name']
        t_id = U.get_team_by_name(t_name)
        series = U.get_my_series(t_id, c_id)
        return HttpResponse(json.dumps([(s.id) for s in series]))


class GetSeriesByCompetitionView(View):
    def post(self, request):
        c_id = request.POST['c_id']
        series = U.get_all_series(c_id)
        return HttpResponse(json.dumps([(s.id,s.Name) for s in series]))
    
class GetDaysByCompetitionView(View):
    def get(self, request):
        c_id = request.GET['c_id']
        days = U.get_days(c_id)
        cd = U.get_current_day()
        return HttpResponse(json.dumps(sorted([d['Day'] for d in days if d['Day'] <= int(cd)], reverse=True)))

class RetrieveB11RankingInfoView(View):
    def post(self, request):
        day = request.POST['day']
        
        b11_comp = U.get_competition(name='Best 11')
        b11_series = U.get_unica_series(b11_comp[0].id)
        _ranking = U.get_ranking(b11_comp[0].id, b11_series[0].id, int(day) - 1)

        if(_ranking is None):
            return HttpResponse(json.dumps({ 'lines' : [None,None] }))

        json_l = json.loads(_ranking[0].RankingLine)
        lines = []
        for k,_v in json_l.items():
            line = []
            line.append(team.Team.objects.get(pk=k).Name.upper())
            line.append(float(_v))
            # _scores_fp= U.get_scores(k) TODO: save b11 results and print in the dashboard table
            # line.append(_scores_fp)
            lines.append(line)

        return HttpResponse(json.dumps({ 'lines': lines }))

class RetrieveRankingInfoView(View):
    def post(self, request):
        c_id = request.POST['c_id']
        s_id = request.POST['s_id']
        
        _ranking = U.get_last_available_ranking(c_id, s_id)

        if(_ranking is None):
            return HttpResponse(json.dumps({ 'lines' : [None,None,None,None,None,None,None,None,None,None] }))

        json_l = json.loads(_ranking[0].RankingLine)
        lines = []
        for l in json_l:
            line = []
            for k,v in l.items():
                line.append(team.Team.objects.get(pk=k).Name.upper())
                for _v in v.values():
                    line.append(float(_v)) 
            lines.append(line)

        return HttpResponse(json.dumps({ 'lines': lines }))
