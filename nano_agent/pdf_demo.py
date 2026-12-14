"""Explicit human-run visual samples, not model-generated evaluation evidence."""
from safe_tools import Workspace
from agent import ROOT
from pdf_engine import STYLES
from test_pdf import BODY

def main():
    w=Workspace(ROOT/"agent_workspace")
    for style in STYLES:
        path="muestra_"+style+".pdf"
        try:
            print(w.create_pdf(path,"Inteligencia artificial: guía práctica",style,BODY))
        except FileExistsError:
            print("Ya existe:",path)

if __name__=="__main__":
    main()
