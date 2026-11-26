import os
from flask import Flask,render_template

app = Flask(__name__)

def list_Folder(folder):
    lista = []
    for i in os.listdir(folder):
        lista.append(i)
    return lista 

@app.route("/")
def Home():
    return render_template("index.html",itens=list_Folder(r"D:\Programação\Trabalho\Neo Projetos"))

if __name__ == "__main__":
    app.run(debug=True)