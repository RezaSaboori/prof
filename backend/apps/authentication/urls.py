from django.urls import path
from . import views

app_name = 'authentication'

urlpatterns = [
    path('api/session/', views.api_session, name='api_session'),
    path('login/',  views.login_view,  name='login'),
    path('logout/', views.logout_view, name='logout'),
]
