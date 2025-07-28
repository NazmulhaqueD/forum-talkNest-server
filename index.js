const express = require('express');
const cors = require('cors');
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
require('dotenv').config()


const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(cors());
app.use(express.json());




const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@dbuser.9mw1e0i.mongodb.net/?retryWrites=true&w=majority&appName=dbUser`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {

        const database = client.db('talk-nest');
        const userCollections = database.collection('users');
        const postCollections = database.collection('posts');

        app.get('/user', async (req, res) => {
            const email = req.query?.email;
            const query = { email: email }
            const result = await userCollections.findOne(query);
            res.send(result);
        });

        app.get('/posts/count', async (req, res) => {
            const email = req.query.email;
            const count = await postCollections.countDocuments({ authorEmail: email });
            res.send({ postCount: count });
        });



        app.get('/posts', async (req, res) => {
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 5;
            const search = req.query.search || '';
            const tag = req.query.tag || '';

            const filter = {};

            if (search) {
                filter.$or = [
                    { title: { $regex: search, $options: 'i' } },
                    { content: { $regex: search, $options: 'i' } }
                ];
            }

            // if (tag) {
            //     filter.tags = tag;
            // }

            const posts = await postCollections.find(filter)
                .sort({ date: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .toArray();

            const total = await postCollections.countDocuments(filter);

            res.send({
                total,
                currentPage: page,
                posts
            });
        });

        app.get('/posts/:id', async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };

            const post = await postCollections.findOne(query);
            res.send(post);
        });




        app.post('/users', async (req, res) => {
            const newUser = req.body;
            const existingUser = await userCollections.findOne({ email: newUser?.email });
            console.log(newUser);

            if (!existingUser) {
                const result = await userCollections.insertOne(newUser);
                res.send(result)
            }
        })

        // user's posts api 
        app.post('/posts', async (req, res) => {
            const newPost = req.body;
            const result = await postCollections.insertOne(newPost);
            res.send(result);
        })

        await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {
        // Ensures that the client will close when you finish/error
        // await client.close();
    }
}
run().catch(console.dir);


app.get('/', (req, res) => {
    console.log('connected');
    res.send('Forum')
})

app.listen(port, () => {
    console.log('Forum connected port of: ', port);
})
